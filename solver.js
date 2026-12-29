/* Sparecut. Pure, deterministic rectangular placement on a whole-unit grid. */
(function attach(root, make) {
  'use strict';
  const api = make();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    // A Blob worker also works from an unzipped file:// page, with no server.
    api.workerSource = () => 'const engine = (' + make.toString() + ')();' +
      'onmessage = e => {try {postMessage(engine.plan(e.data.job, e.data.limit))}' +
      'catch (err) {postMessage({error: err.message})}};';
    root.Sparecut = api;
  }
})(globalThis, function makeSparecut() {
  'use strict';
  const MAX = { edge: 32, scraps: 4, groups: 6, pieces: 24 };
  const DEFAULT_LIMIT = 900000;
  const check = (valid, why) => { if (!valid) throw new Error(why); };
  function integer(n, lo, hi, name) {
    check(Number.isInteger(n) && n >= lo && n <= hi, name + ' must be a whole number from ' + lo + ' to ' + hi + '.');
    return n;
  }
  function label(value, max, name) {
    check(typeof value === 'string' && value.trim().length > 0 && value.length <= max &&
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value), name + ' needs 1–' + max + ' printable characters.');
    return value.trim();
  }
  const size = (p, name) => ({
    w: integer(p?.w, 1, MAX.edge, name + ' width'),
    h: integer(p?.h, 1, MAX.edge, name + ' height')
  });
  // Rebuild from an allowlist. Never merge arbitrary properties into app state.
  function normalize(j) {
    check(j && j.version === 1, 'Open a Sparecut version 1 project.');
    const title = label(j.title, 48, 'Project title');
    check(['cm','in'].includes(j.unit), 'Choose cm or in.');
    check(Array.isArray(j.scraps) && j.scraps.length >= 1 && j.scraps.length <= MAX.scraps, 'Use 1–4 scraps.');
    const scraps = j.scraps.map((s,i) => {
      const {w,h} = size(s, 'Scrap ' + (i+1));
      check(Array.isArray(s.blocked) && s.blocked.length <= w*h, 'Check the marked cells.');
      const cells = s.blocked.map(n => integer(n, 0, w*h-1, 'Marked cell'));
      check(new Set(cells).size === cells.length, 'A cell was marked twice.');
      return {w,h,blocked:cells.sort((a,b) => a-b)};
    });
    const fresh = size(j.fresh, 'New sheet');
    check(Array.isArray(j.parts) && j.parts.length >= 1 && j.parts.length <= MAX.groups, 'Use 1–6 cut list rows.');
    let total = 0;
    const parts = j.parts.map((p,i) => {
      const row = 'Row ' + (i+1);
      const dims = size(p, row);
      const count = integer(p.count, 1, MAX.pieces, row + ' quantity');
      total += count;
      check(['locked','one','free'].includes(p.turn), row + ' needs a rotation setting.');
      return { name:label(p.name, 24, row + ' name'), ...dims, count, turn:p.turn };
    });
    check(total <= MAX.pieces, 'Keep the cut list to 24 pieces total.');
    return {version:1,title,unit:j.unit,scraps,fresh,parts};
  }
  const area = s => s.w * s.h;
  const turns = p => p.turn === 'locked' ? 0 : p.turn === 'one' ? 1 : p.count;
  const needs = job => job.parts.reduce((s,p) => s + p.count, 0);
  const stock = job => job.scraps.reduce((s,b) => s + area(b) - b.blocked.length, 0);
  const demand = job => job.parts.reduce((s,p) => s + area(p)*p.count, 0);
  const tag = p => String.fromCharCode(65+p.part) + (p.copy+1);

  // Independent cell-by-cell witness check. No candidate masks or search code.
  function verify(job, result) {
    const j = normalize(job);
    const n = needs(j);
    const k = integer(result?.fresh,0,n,'New sheet count');
    const boards = j.scraps.concat(Array(k).fill(j.fresh));
    const taken = boards.map(s => new Set(s.blocked || []));
    const seen = new Set(), rotated = j.parts.map(() => 0);
    check(Array.isArray(result.placements) && result.placements.length === n, 'Missing or extra piece.');
    for (const c of result.placements) {
      const g = j.parts[integer(c.part,0,j.parts.length-1,'Piece group')];
      integer(c.copy,0,g.count-1,'Copy');
      check(!seen.has(tag(c)), 'Duplicate copy.');
      seen.add(tag(c));
      const b = boards[integer(c.board,0,boards.length-1,'Sheet')];
      check(typeof c.rotated === 'boolean', 'Missing orientation.');
      if (c.rotated) ++rotated[c.part];
      check(rotated[c.part] <= turns(g), 'Rotation outside allowance.');
      check(c.w === (c.rotated ? g.h : g.w) && c.h === (c.rotated ? g.w : g.h), 'Wrong piece size.');
      integer(c.x,0,b.w-c.w,'Horizontal position');
      integer(c.y,0,b.h-c.h,'Vertical position');
      for (let y=c.y; y<c.y+c.h; ++y) for (let x=c.x; x<c.x+c.w; ++x) {
        const index = y*b.w+x;
        check(!taken[c.board].has(index), 'Overlap or marked cell.');
        taken[c.board].add(index);
      }
    }
    check(taken.slice(j.scraps.length).every(set => set.size > 0), 'Unused new sheet counted.');
    return true;
  }

  // Each bit represents a physical cell. A placement intersecting damage is
  // removed once, before search. All subsequent collisions are bitwise ANDs.
  function choices(p,b) {
    let blocked = 0n;
    for (const i of b.blocked || []) blocked |= 1n << BigInt(i);
    const options = [];
    for (const rotated of turns(p) && p.w !== p.h ? [false,true] : [false]) {
      const w = rotated ? p.h : p.w, h = rotated ? p.w : p.h;
      if (w > b.w || h > b.h) continue;
      const strip = (1n << BigInt(w))-1n;
      let shape = 0n;
      for (let y=0; y<h; ++y) shape |= strip << BigInt(y*b.w);
      for (let y=0; y<=b.h-h; ++y) for (let x=0; x<=b.w-w; ++x) {
        const mask = shape << BigInt(y*b.w+x);
        if (!(mask & blocked)) options.push({x,y,w,h,rotated,mask});
      }
    }
    return options;
  }
  function cut(g,copy,board,c) {
    const {x,y,w,h,rotated} = c;
    return {part:g.id,copy,board,x,y,w,h,rotated};
  }
  function solve(job, {limit=DEFAULT_LIMIT}={}) {
    const j = normalize(job), S = j.scraps.length, N = needs(j);
    integer(limit,0,50000000,'Search budget');
    const A = area(j.fresh);
    const areaBound = Math.max(0,Math.ceil((demand(j)-stock(j))/A));
    let lower = areaBound, probes = 0, nodes = 0;
    const attempts = [];
    const groups = j.parts.map((p,id) => {
      const options = j.scraps.concat(j.fresh).map(b => choices(p,b));
      const live = options.slice(0,S).reduce((n,opts) => n+opts.length,0);
      return {id,p,options,live,size:area(p),allow:turns(p),newCount:options[S].length};
    });
    const candidates = groups.reduce((n,g)=>n+g.live+g.newCount,0);
    function finish(status, placements, reason, group=null) {
      const fresh = placements ? Math.max(S,...placements.map(c=>c.board+1))-S : null;
      const result = {status,fresh,placements:placements || [], lower:status==='optimal'?fresh:lower,
        areaBound, probes,nodes,limit,candidates,attempts,reason,group};
      if (placements) verify(j,result);
      return result;
    }
    let mustUseFreshArea = 0, atMost = 0;
    for (const g of groups) {
      if (!g.live && !g.newCount) return finish('impossible', null, 'size',g.id);
      const straight = g.options.some(options=>options.some(c=>!c.rotated));
      if (!straight && g.p.count>g.allow) return finish('impossible', null,'orientation',g.id);
      if (!g.live) mustUseFreshArea += g.size*g.p.count;
      if (g.newCount) atMost += g.p.count;
    }
    lower = Math.max(lower, Math.ceil(mustUseFreshArea/A));
    if (lower>atMost) return finish('impossible',null,'capacity');
    const order = k => groups.slice().sort((a,b) =>
      Number(!!a.newCount)-Number(!!b.newCount) ||
      (a.live+k*a.newCount)/a.p.count - (b.live+k*b.newCount)/b.p.count ||
      b.size-a.size || a.id-b.id);
    const list = (g,b) => g.options[Math.min(b,S)];
    // Cheap constructive upper bound, kept if the exact pass runs out of work.
    function greedy() {
      const masks = Array(S+N).fill(0n), out = [];
      let opened = 0;
      for (const g of order(1)) {
        let left = g.allow;
        for (let copy=0; copy<g.p.count; ++copy) {
          let added = false;
          for (let b=0; !added && b<=S+opened; ++b) {
            for (const c of list(g,b)) {
              if ((c.rotated && !left) || (c.mask & masks[b])) continue;
              if (b === S+opened) ++opened;
              masks[b] |= c.mask;
              if (c.rotated) --left;
              out.push(cut(g,copy,b,c));
              added = true;
              break;
            }
          }
          if (!added) return null;
        }
      }
      return {out,opened};
    }
    const best = greedy();
    if (best && best.opened===lower) return finish('optimal',best.out,lower===0?'zero':'bound');

    // Iterative deepening in new sheets. Within a group, identical pieces are
    // exchangeable, so visit only increasing (sheet, option) tuples. Unopened
    // fresh sheets are indistinguishable, so introduce them in numerical order.
    const stop = best ? best.opened-1 : atMost;
    for (let k=lower; k<=stop; ++k) {
      const sorted = order(k);
      const masks = Array(S+k).fill(0n);
      const path = [];
      let exhaustedBudget = false;
      const start = probes;
      function visit(i,copy,from,offset,used,opened) {
        if (i===sorted.length) return true;
        ++nodes;
        const g=sorted[i];
        for (let b=from; b<Math.min(S+opened+1,S+k); ++b) {
          const options = list(g,b);
          for (let t=b===from ? offset : 0; t<options.length; ++t) {
            if (probes>=limit) { exhaustedBudget=true; return false; }
            ++probes;
            const c=options[t];
            if ((c.rotated && used>=g.allow) || (c.mask & masks[b])) continue;
            const nextOpened=Math.max(opened,b-S+1);
            masks[b] |= c.mask;
            path.push(cut(g,copy,b,c));
            const found = copy+1===g.p.count
              ? visit(i+1,0,0,0,0,nextOpened)
              : visit(i,copy+1,b,t+1,used+Number(c.rotated),nextOpened);
            if (found) return true;
            path.pop();
            masks[b] ^= c.mask;
            if (exhaustedBudget) return false;
          }
        }
        return false;
      }
      const found = visit(0,0,0,0,0,0);
      attempts.push({k,probes:probes-start,outcome:found?'fit':exhaustedBudget?'limit':'ruled out'});
      if (found) return finish('optimal',path,'search');
      if (exhaustedBudget) return finish(best?'bounded':'unknown',best?.out,'budget');
      lower=k+1;
    }
    return best ? finish('optimal',best.out,'search') : finish('impossible',null,'search');
  }

  // A separate counterfactual, never a silent edit. Only a locked group may
  // acquire ONE rotated copy. Every offered alternative has its own witness.
  function plan(job, limit=DEFAULT_LIMIT) {
    const j = normalize(job);
    const base = solve(j,{limit});
    let alternative = null;
    let tried = 0, unresolved = 0;
    if (base.fresh===null || base.fresh>base.areaBound) {
      for (let i=0; i<j.parts.length; ++i) {
        const p=j.parts[i];
        if (p.turn!=='locked' || p.w===p.h) continue;
        ++tried;
        const changed = {...j,parts:j.parts.map((q,id) => id===i ? {...q,turn:'one'} : q)};
        const result = solve(changed,{limit:Math.floor(limit/2)});
        if (['bounded','unknown'].includes(result.status)) ++unresolved;
        const turned = result.placements.find(c => c.part===i && c.rotated);
        if (turned && result.fresh < (alternative?.result.fresh ?? base.fresh ?? Infinity)) {
          alternative={index:i,turned,job:changed,result};
          if (result.fresh===base.areaBound) break;
        }
      }
    }
    return {base,alternative,tried,unresolved};
  }
  return {MAX,DEFAULT_LIMIT,normalize,verify,solve,plan,stock,demand,needs,tag};
});
