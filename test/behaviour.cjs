
'use strict';
const assert = require('node:assert/strict');
const s = require('../solver.js');
const [gift,library,split,empty] = require('../examples.js');
const cases = [];
function test(name,run){run(); cases.push(name); console.log('PASS',name);}
const clone=structuredClone;
const problem=(p,edit)=>{const j=clone(p);edit(j);return j;};
const planned=s.plan(gift);
const alt=planned.alternative;
const changed=alt.job;
const damage=problem(changed,j=>j.scraps[0].blocked.push(215));
test('Gift drive has an area tie and a geometric obstruction',()=>{
  assert.equal(s.demand(gift),192);
  assert.equal(s.stock(gift),192);
  assert.equal(s.needs(gift),7);
  assert.equal(planned.base.areaBound,0);
  assert.equal(planned.base.status,'optimal');
  assert.equal(planned.base.fresh,1);
  assert.deepEqual(planned.base.attempts,[{k:0,probes:112683,outcome:'ruled out'}]);
  assert.deepEqual(planned.base.placements.filter(c=>c.board).map(s.tag),['A2']);
});
test('Exactly one permission changes, with no implicit edits',()=>{
  assert.equal(gift.parts[1].turn,'locked');
  assert.equal(alt.index,1);
  assert.deepEqual(changed,problem(gift,j=>j.parts[1].turn='one'));
  assert.deepEqual(alt.turned,{part:1,copy:2,board:0,x:8,y:0,w:4,h:6,rotated:true});
  assert.equal(alt.result.status,'optimal');
  assert.equal(alt.result.fresh,0);
  assert.equal(alt.result.placements.filter(c=>c.rotated).length,1);
  assert(s.verify(changed,alt.result));
  assert.throws(()=>s.verify(gift,alt.result),/Rotation/);
});
test('One additional damaged cell makes zero sheets impossible',()=>{
  const r=s.plan(damage);
  assert.equal(s.stock(damage),191);
  assert.deepEqual([r.base.status,r.base.fresh,r.base.areaBound,r.alternative],['optimal',1,1,null]);
});
test('The small split scrap can be checked by hand',()=>{
  const r=s.plan(split);
  assert.equal(r.base.fresh,1);
  assert.equal(r.alternative.result.fresh,0);
  assert.equal(r.alternative.turned.w,2);
});
test('Multiple irregular scraps and inches',()=>{
  const r=s.solve(library);
  assert.equal(r.fresh,0);
  assert.equal(new Set(r.placements.map(c=>c.board)).size,2);
  assert(s.verify(library,r));
});
test('Bounded search keeps a legal witness without claiming optimality',()=>{
  const r=s.solve(changed,{limit:0});
  assert.equal(r.status,'bounded');
  assert.deepEqual([r.fresh,r.lower],[1,0]);
  assert(s.verify(changed,r));
});
test('No witness on cutoff stays unknown even when the job is feasible',()=>{
  const j=problem(changed,j=>j.fresh={w:1,h:1});
  assert.equal(s.solve(j,{limit:0}).status,'unknown');
  assert.equal(s.solve(j).fresh,0);
});
test('A completely damaged scrap and two distinct fresh sheets',()=>{
  const j=problem(empty,j=>{
    j.scraps=[{w:1,h:1,blocked:[0]}];j.fresh={w:6,h:4};j.parts[0].count=2;
  });
  const r=s.solve(j);
  assert.deepEqual(r.placements.map(p=>p.board),[1,2]);
  assert.equal(r.fresh,2);
  assert.equal(r.status,'optimal');
});
test('Impossible dimensions and a one-turn escape',()=>{
  const j=problem(empty,j=>{j.scraps=[{w:1,h:1,blocked:[]}];j.fresh={w:4,h:6};});
  const r=s.plan(j);
  assert.equal(r.base.status,'impossible');
  assert.equal(r.alternative.result.fresh,1);
  j.parts[0].count=2;j.parts[0].turn='one';
  assert.equal(s.solve(j).status,'impossible');
});
test('Edge contact is legal and square rotations are unnecessary',()=>{
  const j=problem(empty,j=>{
    j.scraps=[{w:12,h:8,blocked:[]}];
    j.parts=[{name:'Square',w:2,h:2,count:24,turn:'free'}];
  });
  const r=s.solve(j);
  assert.equal(r.fresh,0);
  assert.equal(r.placements.filter(c=>c.rotated).length,0);
  assert(s.verify(j,r));
});
test('Reject malformed jobs, repeated damage, extra quantities and invalid coordinates',()=>{
  for(const edit of [j=>j.scraps=[],j=>j.parts=[],j=>j.version=0,j=>j.unit='yd',
    j=>j.parts[0].w=0,j=>j.parts[0].count=-2,j=>j.parts[0].count=24,
    j=>j.scraps[0].blocked=[0,0],j=>j.scraps[0].blocked=[216],j=>j.title=' ',
    j=>j.parts[1].turn='auto',j=>j.fresh.w=33,j=>j.parts[0].h=0.25]){
    assert.throws(()=>s.solve(problem(gift,edit)));
  }
});
test('Tamper rejection by the independent witness check',()=>{
  for(const edit of [r=>r.placements.pop(),r=>r.placements[0].x=-1,r=>r.placements[0].board=1,
    r=>r.placements[0].x=10,r=>r.placements[0].x=1,r=>r.placements[0].w=1,
    r=>r.fresh=1,r=>r.placements[1]=r.placements[0]]){
    assert.throws(()=>s.verify(changed,problem(alt.result,edit)));
  }
});
test('Deterministic unlimited-boundary example',()=>{
  const j=problem(empty,j=>{j.scraps=[{w:32,h:32,blocked:[]}];j.parts[0].w=32;j.parts[0].h=32;});
  assert.equal(s.solve(j).fresh,0);
  assert.deepEqual(s.plan(j),s.plan(j));
});
console.log(`${cases.length} regression groups passed`);
