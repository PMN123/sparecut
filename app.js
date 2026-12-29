
'use strict';
const Engine = window.Sparecut;
const {esc, colors, paper, sheet, dims, draw} = window.Paper;
const {tag,needs,stock,demand} = Engine;
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const copy = o => JSON.parse(JSON.stringify(o));
const iconPaths = {
  open:'M3 7V4h7l2 3h9v3M3 7v13h16l3-10H6L3 20',
  save:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.1',
  edit:'m16 4 4 4M4 20l1-5L17 3l4 4L9 19z',
  undo:'M9 5 3 10l6 5M4 10h10a6 6 0 0 1 6 6v2',
  redo:'m15 5 6 5-6 5m5-5H10a6 6 0 0 0-6 6v2',
  guide:'M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3zM12 6v14',
  plus:'M5 12h14M12 5v14',
  minus:'M5 12h14', close:'m6 6 12 12M18 6 6 18',
  down:'m6 9 6 6 6-6',
  samples:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  next:'M4 12h16m-6-6 6 6-6 6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 11h2v5h2M12 7h.1',
  local:'M12 2 4 6v6c0 5 8 10 8 10s8-5 8-10V6zM8.5 12l2.5 2.5L16 9',
  bin:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  turn:'M5 5h10a6 6 0 0 1 6 6v2m-4-3 4 4 3-4M3 10h10v10H3z',
  check:'m4 12 5 5L20 6',
  ruler:'M2 6h20v12H2zM6 6v6m4-6v3m4-3v6m4-6v3',
  sliders:'M4 7h5m4 0h7M4 17h10m4 0h2M9 4h4v6H9zM14 14h4v6h-4z',
  star:'M12 2C11 9 9 11 2 12c7 1 9 3 10 10 1-7 3-9 10-10-7-1-9-3-10-10z',
  damage:'M3 12l9-9h9v9l-9 9H3zM4 20l16-16M3 16l13-13M8 21 21 8',
  sheet:'M5 3h10l4 4v14H5zM15 3v5h4',
  print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17 10h1',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  grid:'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18'
};
function icon(name) {
  return `<svg aria-hidden="true" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[name]}"/></svg>`;
}
$$('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
const symbol = i => String.fromCharCode(i+65);
const ident = (p,txt=tag(p)) => `<span class="chip" style="--chip:${colors[p.part]}">${esc(txt)}</span>`;
const note = (s) => { $('#announce').textContent=s; };
let toastTimer;
function toast(s) {
  clearTimeout(toastTimer);
  $('#toast').textContent=s;
  $('#toast').hidden=false;
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3600);
}
const num = n => n.toLocaleString('en-US');
const dataURI = (title,ext) => (title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'') || 'sparecut')+'.'+ext;
function download(data,type,name) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');
  a.href=url;
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
let job = Engine.normalize(samples[0]);
let output = null, active=0, preview=false, painting=false, selected='', confirmTurn=null;
let undo=[], redo=[], worker=null, task=0, searchTimer, inFlight=false, errorText='';
let extended=false, focusCell=null;
const current = () => preview ? output.alternative.job : job;
const result = () => preview ? output.alternative.result : output?.base;
const allowed = r => !!r && r.fresh!==null;
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
function historyButtons() {
  $('[data-cmd="undo"]').disabled=preview||painting||!undo.length;
  $('[data-cmd="redo"]').disabled=preview||painting||!redo.length;
  $('[data-cmd="save"]').disabled=preview||painting;
  $('[data-cmd="guide"]').disabled=preview||painting||!allowed(result())||!!errorText;
}
function remember() {
  undo.push(copy(job));
  if(undo.length>60)undo.shift();
  redo=[];
}
function commit(raw, options={}) {
  const next=Engine.normalize(raw);
  if(!same(next,job)) {
    if(!options.history)remember();
    job=next;
  }
  preview=false;
  painting=false;
  confirmTurn=options.turn||null;
  active=Math.min(options.active??active,job.scraps.length-1);
  focusCell=null;
  selected='';
  errorText='';
  extended=false;
  calculate(options.keepRows,options.quick);
}
function calculate(keepRows=false,quick=false){
  const id=++task;
  clearTimeout(searchTimer);
  worker?.terminate();
  worker=null;
  output=null;
  inFlight=true;
  render(keepRows);
  const limit=extended?8000000:Engine.DEFAULT_LIMIT;
  const done=data=>{
    if(id!==task)return;
    worker?.terminate();
    worker=null;
    inFlight=false;
    try {
      if(data.error)throw new Error(data.error);
      if(allowed(data.base))Engine.verify(job,data.base);
      if(data.alternative)Engine.verify(data.alternative.job,data.alternative.result);
      output=data;
      if(confirmTurn&&data.base.fresh!==0)confirmTurn=null;
      active=Math.max(0,Math.min(active,job.scraps.length+(result().fresh||0)-1));
      const r=result();
      note(allowed(r)?`${r.fresh} new sheets, ${r.status==='optimal'?'minimum proved':'minimum unknown'}.`:'No completed plan.');
    } catch(err) {errorText='Could not verify this plan. '+err.message;}
    render(true);
  };
  const local=()=>{
    if(id!==task)return;
    try {done(Engine.plan(job,limit));} catch(err){done({error:err.message});}
  };
  searchTimer=setTimeout(()=>{
    if(!window.Worker) return local();
    let url;
    try {
      url=URL.createObjectURL(new Blob([Engine.workerSource()],{type:'text/javascript'}));
      worker=new Worker(url);
      worker.onmessage=e=>done(e.data);
      worker.onerror=e=>{e.preventDefault();local();};
      worker.postMessage({job,limit});
    }catch(_){local();}
    finally {if(url)URL.revokeObjectURL(url);}
  },quick?110:0);
}


function render(keepRows=false) {
  const j=current();
  $('#title').textContent=j.title;
  document.title=j.title+' · Sparecut';
  $('#summary').innerHTML=`${needs(j)} piece${needs(j)===1?'':'s'} <b>·</b> ${num(demand(j))} ${j.unit}² needed <b>·</b> ${num(stock(j))} ${j.unit}² usable on scraps`;
  $('#unit').innerHTML=esc(j.unit)+icon('down');
  $('#unit').disabled=painting||preview;
  if(!keepRows)renderRows();
  renderSheets();
  renderBoard();
  renderPlan();
  historyButtons();
  $('[data-cmd="add"]').disabled=j.parts.length>=Engine.MAX.groups||needs(j)>=Engine.MAX.pieces||preview||painting;
  $('#cuts').toggleAttribute('inert',preview||painting);
  $('#workspace').classList.toggle('preview',preview);
  $('#workspace').classList.toggle('painting',painting);
  $('#workspace').setAttribute('aria-busy',String(inFlight));
  $('[data-cmd="rename"]').disabled=preview||painting;
  ['open','samples'].forEach(cmd=>$(`[data-cmd="${cmd}"]`).disabled=preview||painting);
}
function renderRows(){
  const j=current();
  $('#rows').innerHTML=j.parts.map((p,i)=>{
    const row=symbol(i);
    const cellInput=(field,label,max=32)=>`<input type="number" min="1" max="${max}" inputmode="numeric" required data-key="${field}" aria-label="${row} ${label}" title="${label}" value="${p[field]}">`;
    return `<div class="cut-row" data-id="${i}">
      <div class="row-label">${ident({part:i},row)}
        <input class="name" data-key="name" aria-label="${row} piece name" value="${esc(p.name)}" maxlength="24" required>
        <button class="remove" data-cmd="remove" aria-label="Remove row ${row}" title="Remove row ${row}" ${j.parts.length===1?'disabled':''}>${icon('close')}</button>
      </div>
      <div class="cut-values">
        <label><small>Width</small>${cellInput('w','width')}</label>
        <span>×</span>
        <label><small>Height</small>${cellInput('h','height')}</label>
        <label class="qty"><small>Qty</small>${cellInput('count','quantity',24)}</label>
        <label class="rot"><small>Rotate 90°</small>
          <select data-key="turn" aria-label="${row} rotation" title="How many copies may turn?">
            ${[['locked','None'],['one','One'],['free','Any']].map(([v,t])=>`<option value="${v}" ${p.turn===v?'selected':''}>${t}</option>`).join('')}
          </select>
        </label>
      </div>
    </div>`;
  }).join('');
}
function readRows() {
  const draft=copy(job);
  draft.parts=$$('.cut-row').map(row=>Object.fromEntries(Array.from(row.querySelectorAll('[data-key]'),e=>[e.dataset.key,e.type==='number'?e.valueAsNumber:e.value])));
  return Engine.normalize(draft);
}
function invalidate(err){
  ++task;
  clearTimeout(searchTimer);
  worker?.terminate();
  output=null;
  inFlight=false;
  errorText=err.message;
  active=Math.min(active,job.scraps.length-1);
  render(true);
  note(errorText);
  $('[data-cmd="save"]').disabled=true;
}
$('#rows').addEventListener('input',()=>{
  try{
    const next=readRows();
    if(!same(next,job)||errorText)commit(next,{keepRows:true,quick:true});
  }catch(err){invalidate(err);}
});
$('#rows').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});
function renderSheets(){
  const j=current(),r=result(), b=paper(j,active);
  const n=j.scraps.length+(r?.fresh||0);
  const tab=(i)=>`<button class="tab ${i===active?'current':''}" data-cmd="sheet" data-index="${i}" aria-pressed="${i===active}" ${painting?'disabled':''}>${i<j.scraps.length?icon('grid'):icon('sheet')}${sheet(j,i)}</button>`;
  let tabs=Array.from({length:n},(_,i)=>tab(i)).join('');
  if(j.scraps.length<Engine.MAX.scraps&&!preview&&!painting)tabs+=`<button data-cmd="scrap" class="tab plus">${icon('plus')} Scrap</button>`;
  $('#sheets').innerHTML=`<div class="tabline"><div id="tabs">${tabs}</div></div>
    <div class="tools">
    <button class="measure" data-cmd="size" aria-label="Edit ${sheet(j,active)} size" ${preview||painting?'disabled':''}>${icon('ruler')}${dims(b)} ${j.unit} ${icon('edit')}</button>
    <div class="spacer"></div>
    ${painting?`<button class="brush" data-cmd="clear">Clear</button><button class="brush" data-cmd="cancelPaint">Cancel</button><button class="brush selected" data-cmd="donePaint">${icon('check')} Done</button>`:
      preview?`<span class="preview-label">${icon('turn')} Turn preview</span>`:
      active<j.scraps.length?`<button data-cmd="paint" class="brush" ${errorText?'disabled':''}>${icon('damage')} Mark damage</button>`:
      `<span class="preview-label">New sheet</span>`}
    </div>`;
  const tabBar=$('#tabs'),currentTab=$('#tabs .current');
  if(currentTab)tabBar.scrollLeft=Math.max(0,currentTab.offsetLeft-tabBar.offsetLeft-45);
}
let brush=null;
// Only the on-screen SVG gets a moving inner group. Keep the transparent
// hit plane, printed guide, download and solver coordinates unchanged.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let priorSheet, highlighted = null;
function shadePaper() {
  const svg = $('#drawing svg');
  if (!svg || painting) return;
  // The repeating highlights follow each physical piece in the preview.
  // Do not add artwork or dimensions to the print and SVG export paths.
  const id = 'surface';
  svg.querySelector('defs').insertAdjacentHTML('beforeend',`
    <pattern id="${id}" width="17" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(14)">
      <path d="M1 1h.7m6 1h1M4 8h2m6 1h.5m2-4h1M2 11h1" stroke="#fff" stroke-opacity=".24" stroke-width=".9"/>
      <path d="M2 5h1.3M10 6h1M7 11h.4m5-9h1" stroke="#331d5a" stroke-opacity=".13" stroke-width=".85"/>
    </pattern>`);
  for (const group of svg.querySelectorAll('[data-piece]')) {
    const face = group.querySelector('rect');
    const grain = face.cloneNode();
    grain.removeAttribute('stroke');
    grain.removeAttribute('stroke-width');
    grain.setAttribute('fill','url(#'+id+')');
    grain.setAttribute('data-grain','');
    face.after(grain);
  }
}
function arrange(pieces) {
  if (inFlight || painting) return;
  const grid = paper(current(), active);
  const previous = priorSheet;
  priorSheet={sheet:active, w:grid.w, h:grid.h, pieces};
  if (calm.matches || document.hidden || !Element.prototype.animate) return;
  const scale = Number($('#drawing [data-hit]').dataset.u);
  const shared = previous?.sheet===active && previous.w===grid.w && previous.h===grid.h;
  const order = $$('#drawing [data-piece]');
  for (const [i,piece] of pieces.entries()) {
    const old = shared && previous.pieces.find(p=>tag(p)===tag(piece));
    const group=order[i];
    const same=old && (old.w===piece.w && old.h===piece.h || old.w===piece.h && old.h===piece.w);
    const turn = same && old.rotated!==piece.rotated;
    const dx=same?(old.x+old.w/2-piece.x-piece.w/2)*scale:0;
    const dy=same?(old.y+old.h/2-piece.y-piece.h/2)*scale:0;
    if(same && !dx && !dy && !turn) continue;
    const sheet = document.createElementNS(group.namespaceURI,'g');
    const items=Array.from(group.children).filter(item=>item.tagName!=='title');
    sheet.append(...items);
    group.append(sheet);
    sheet.style.transformBox='fill-box';
    sheet.style.transformOrigin='center';
    const angle=turn?(piece.rotated?-90:90):0;
    const keyframes=same?[
      {transform:`translate(${dx}px,${dy}px) rotate(${angle}deg)`},
      {transform:`translate(${dx*.45}px,${dy*.45-15}px) rotate(${angle*.58-3}deg) scale(1.04)`,offset:.44},
      {transform:'translate(0,0) rotate(0)'}
    ]:[
      {opacity:.1,transform:`translateY(${previous?-35:-16}px) rotate(-5deg) scale(.9)`},
      {opacity:1,transform:'translateY(0) rotate(0) scale(1)'}
    ];
    sheet.animate(keyframes, {duration:same?570:370,delay:Math.min(i,7)*29+(previous&&!same?155:0),
      easing:'cubic-bezier(.22,.65,.24,1)',fill:'backwards'});
  }
}
calm.addEventListener('change',()=>{
  if(calm.matches) $('#drawing').getAnimations({subtree:true}).forEach(a=>a.cancel());
});

// Locate a whole group from the list or one paper piece from the mat.
function trace(group, single='') {
  const key=group===undefined ? '' : String(group)+single;
  if(highlighted===key) return;
  highlighted=key;
  for (const node of $$('#drawing [data-piece]')) {
    const code=node.dataset.piece;
    node.classList.toggle('tracked',!!key && (single?code===single:code[0]===symbol(group)));
  }
  for(const row of $$('#rows .cut-row')) row.classList.toggle('tracked',!!key && +row.dataset.id===group);
}
function traceRow(e) {
  const row=e.target.closest('.cut-row');
  trace(row?+row.dataset.id:undefined);
}
$('#rows').addEventListener('pointerover',traceRow);
$('#rows').addEventListener('focusin',traceRow);
$('#rows').addEventListener('pointerleave',()=>trace());
$('#rows').addEventListener('focusout',()=>trace());
$('#mat').addEventListener('pointermove',e=>{
  if (painting || e.pointerType==='touch') return;
  const cell=cellAt(e), piece=cell && pieceAt(cell);
  trace(piece?.part,piece?tag(piece):'');
});
$('#mat').addEventListener('pointerleave',()=>trace());
function traceTurn(e){
  const turn = output?.alternative?.turned;
  if (turn && e.target.closest('[data-cmd="preview"]')) trace(turn.part,tag(turn));
  else trace();
}
$('#plan').addEventListener('pointerover',traceTurn);
$('#plan').addEventListener('focusin',traceTurn);
$('#plan').addEventListener('pointerleave',()=>trace());
$('#plan').addEventListener('focusout',()=>trace());

function renderBoard(){
  const j=current(),r=result();
  const planJob=painting?brush:j;
  const pieces=(r?.placements||[]).filter(c=>c.board===active);
  $('#drawing').innerHTML=draw(planJob,r,active,{paint:painting,focus:selected});
  shadePaper();
  arrange(pieces);
  highlighted=null;
  const focused = document.activeElement?.closest('.cut-row');
  trace(focused?+focused.dataset.id:undefined);
  const mat=$('#mat');
  mat.setAttribute('aria-label',painting?'Mark damage. Use arrow keys to move, Space to toggle, then Done.':sheet(j,active)+'. Use arrow keys to explore cells, or open the cut guide for all positions.');
  const focus=pieces.find(c=>tag(c)===selected);
  let caption=`<span><i class="blank"></i>Free</span><span><i class="hatch"></i>Damaged</span><span>${icon('turn')} Turned</span><span class="spacer"></span><strong>${pieces.length} of ${needs(j)} here</strong>`;
  if(focus)caption=`${ident(focus)}<span class="clip">${esc(j.parts[focus.part].name)}</span><span class="spacer"></span><span>${focus.x} right · ${focus.y} down (${j.unit})</span><button data-cmd="clearFocus" aria-label="Clear highlight">${icon('close')}</button>`;
  if(painting)caption=`<span>Click or drag to mark or restore squares.</span><strong id="marked">${paper(brush,active).blocked.length} marked</strong>`;
  else if(inFlight)caption='<span>Finding placements…</span>';
  else if(!allowed(r))caption='<span>Showing available paper only</span>';
  $('#matFoot').innerHTML=caption;
  if(focusCell && document.activeElement===mat)cursor(focusCell);
}
function proofLabel(r){
  return ({optimal:'Minimum proved',bounded:'Minimum unknown',unknown:'Search stopped',impossible:'No fit proved'})[r.status];
}
function renderPlan(){
  const j=current(),r=result(),panel=$('#plan');
  const head=`<div class="bar"><h2>${preview?'Preview':'Your plan'}</h2>${r&&!painting?`<button data-cmd="proof" class="text-link" title="See search details">Why? ${icon('help')}</button>`:''}</div>`;
  if(errorText){panel.innerHTML=head+`<div class="alert"><h3>Check the cut list</h3><p>${esc(errorText)}</p><button class="outline" data-cmd="resetInput">Restore valid values</button></div>`;return;}
  if(painting){panel.innerHTML=head+`<div class="aside-tip"><span class="block-icon">${icon('damage')}</span><h3>Draw around damage</h3><p>Mark every square touched by a stain, tear or missing corner. Sparecut keeps those cells empty.</p><p>Start on a marked square to erase. Use the arrow keys and Space for precise edits.</p><button class="primary full" data-cmd="donePaint">Replan ${icon('next')}</button></div>`;return;}
  if(!r){panel.innerHTML=head+'<p class="waiting">Checking every piece…</p>';return;}
  const placed=r.placements.filter(c=>c.board<j.scraps.length);
  const onScraps=placed.reduce((a,c)=>a+c.w*c.h,0);
  const segments=r.placements.slice().sort((a,b)=>(a.board>=j.scraps.length)-(b.board>=j.scraps.length)||a.part-b.part);
  const cert=`<span class="cert ${r.status==='optimal'?'':'warm'}">${icon(r.status==='optimal'?'check':'info')} ${proofLabel(r)}</span>`;
  const improve=()=>extended?'':`<button class="outline small full" data-cmd="deeper">Search longer</button>`;
  let summary='';
  if(allowed(r)){
    summary=`<div class="result"><div class="count"><strong>${r.fresh}</strong> new sheet${r.fresh===1?'':'s'}</div>${cert}
      <div class="meter" aria-hidden="true">${segments.map(c=>`<i style="background:${c.board<j.scraps.length?colors[c.part]:'#65616b'}"></i>`).join('')}</div>
      <div class="scrap-use"><strong>${placed.length} of ${needs(j)}</strong> pieces from scraps</div>
      <p>${onScraps} of ${stock(j)} ${j.unit}² used on scraps</p>
      ${r.status==='bounded'?`<p>At least ${r.lower} new. This layout is checked, but a smaller count may work.</p>${improve()}`:''}
    </div>`;
  }else{
    const details=r.status==='unknown'?'The search limit was reached. A layout may still exist.':
      r.group!==null?`Row ${symbol(r.group)} cannot fit with the current sizes and turns.`:'These pieces cannot all fit, even with more sheets of this size.';
    summary=`<div class="result"><h3>${r.status==='unknown'?'No plan yet':'No complete layout'}</h3><p>${details}</p>${r.status==='unknown'?improve():''}</div>`;
  }
  let tip='';
  const alt=output.alternative;
  if(preview){
    tip=`<div class="tip pending"><div class="kicker">${icon('turn')} Preview only</div><h3>Keep this turn?</h3><p>${tag(alt.turned)} is now ${dims(alt.turned)} ${j.unit}. All other rotation limits stay in place.</p>
    <button class="primary full" data-cmd="accept">${icon('check')} Apply turn</button><button class="plain full" data-cmd="cancelPreview" title="Back to original" aria-label="Back to original">${icon('close')}</button></div>`;
  } else if(alt){
    const saved=r.fresh-alt.result.fresh;
    const headline=!allowed(r)?'One turn finds a fit':r.status==='optimal'&&saved===1?'One turn saves a sheet':`${saved} fewer than this plan`;
    tip=`<div class="tip"><div class="kicker">${icon('turn')} Try one change</div><h3>${headline}</h3>
    <p>Allow ${tag(alt.turned)} (${esc(j.parts[alt.index].name)}) to turn 90°. ${alt.result.fresh===0?'All '+needs(j)+' fit on scraps.':'Use '+alt.result.fresh+' new.'}</p>
    <button class="primary full" data-cmd="preview">Preview turn ${icon('next')}</button></div>`;
  } else if(allowed(r)&&r.fresh===0){
    const turned=r.placements.filter(c=>c.rotated);
    tip=`<div class="tip clear"><div class="kicker">${icon('check')} All pieces fit</div><h3>${confirmTurn?'Turn applied':'Scraps are enough'}</h3>
    <p>${turned.length?turned.map(tag).join(', ')+' turned 90°. ':''}Use the measured guide to transfer the layout to paper.</p>
    <button class="secondary full" data-cmd="guide">View cut guide ${icon('next')}</button></div>`;
  } else {
    const areaGap=demand(j)-stock(j);
    const msg=areaGap>0?`The cut list needs ${areaGap} ${j.unit}² more than the scraps provide. Turning pieces cannot close that gap.`:
      output.unresolved?'The one-turn search reached its limit. A better layout may exist.':'Try adding an offcut or changing the stock size.';
    tip=`<div class="aside-tip"><h3>${areaGap>0?'Short on area':'Try another scrap'}</h3><p>${msg}</p>${output.unresolved&&r.status!=='bounded'?improve():''}${j.scraps.length<4?'<button class="outline small full" data-cmd="scrap">Add a scrap</button>':''}</div>`;
  }
  const stockRow=`<button class="stock" data-cmd="fresh" ${preview?'disabled':''}>${icon('sheet')} <span>New sheet size<small>${dims(j.fresh)} ${j.unit}</small></span><span class="spacer"></span>${icon('edit')}</button>`;
  panel.innerHTML=head+summary+tip+stockRow;
}


const modal=$('#modal');
function dialog(title,body,size=''){
  modal.className=size;
  modal.innerHTML=`<div class="dialogbar"><h2 id="dialogTitle">${esc(title)}</h2><button data-cmd="close" class="outline square" aria-label="Close dialog">${icon('close')}</button></div><div class="dialogbody">${body}</div>`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  modal.querySelector('[autofocus]')?.focus();
}
function close(){if(modal.open)modal.close();modal.replaceChildren();}
function help(){
  dialog('How Sparecut works',`
    <p class="lead">Find a way to cut every rectangle while opening as few new sheets as possible.</p>
    <ol class="steps">
      <li><h3>Measure the paper</h3><p>One grid square is 1 cm or 1 inch on each side. Set the bounding size of each scrap. Mark damage, stains and missing corners. Count partly unusable cells as damaged.</p></li>
      <li><h3>Fill in your cut list</h3><p>Enter whole widths, heights and quantities. Rotation controls how many copies may turn 90°. Keep it at None for directional patterns. A one-turn preview never changes the list until you apply it.</p></li>
      <li><h3>Check the fit</h3><p>Select a piece for its position, or use the cut guide. Positions start at the top left. Cuts have zero width and may share edges. Include margins in the sizes. Some layouts need interior cuts.</p></li>
    </ol>
    <p>Up to 4 scraps, 6 groups and 24 pieces. Each side can be 1–32 units. New sheets all have the same size. Adjusting units reinterprets the numbers. It does not convert measurements.</p>
    <p>The search runs on this device. No account, network or automatic saving. Save a project file before leaving. It holds the measurements and rotation permissions, without cut progress.</p>
    <button class="primary" data-cmd="close">Back to the mat</button>`);
}
function proof(){
  const j=current(),r=result();
  const desc={
    zero:'All pieces fit without opening any new paper. Zero is the smallest possible number.',
    bound:'The layout matches a lower bound from total area or pieces that cannot fit on any scrap.',
    size:'At least one piece has no legal position on any scrap or new sheet.',
    orientation:'Too many copies would need a turn for this rotation limit.',
    capacity:'Even a separate sheet for each piece that fits new paper does not give enough area.',
    search:r.status==='impossible'?'The search ruled out every useful sheet count.':'Every smaller sheet count was ruled out by area, dimensions or exhaustive search.',
    budget:'The search used its check allowance. A better fit may exist.'
  };
  const list=r.attempts.map(a=>`<tr><td>${a.k}</td><td>${num(a.probes)}</td><td>${a.outcome}</td></tr>`).join('');
  dialog('Why this result?',`
    <div class="kicker">${icon('grid')} ${proofLabel(r)}${preview?' · preview':''}</div>
    <h3>${allowed(r)?r.fresh+' new sheet'+(r.fresh===1?'':'s'):r.status==='impossible'?'No fit':'Minimum unknown'}</h3>
    <p>${desc[r.reason]}</p>
    <div class="facts"><div><b>${num(demand(j))}</b>Required ${j.unit}²</div><div><b>${num(stock(j))}</b>Usable ${j.unit}²</div><div><b>${r.areaBound}</b>Area floor</div></div>
    <p>Sparecut tries a quick layout, then searches for a better one. It tests whole-grid positions and backs up when a choice blocks a later piece. Identical copies share the same ordering.</p>
    ${list?`<table><thead><tr><th>New sheets</th><th>Placement checks</th><th>Search</th></tr></thead><tbody>${list}</tbody></table>`:''}
    <p class="subtle">${num(r.probes)} of ${num(r.limit)} search checks used. One check tests a candidate, not a complete layout. The initial layout and bounds are counted separately.</p>
    ${allowed(r)?`<div class="verified">${icon('check')} ${needs(j)} pieces checked for size, rotation, overlap, edges and damage.</div>`:''}
    <p>Optimality is about new sheet count on this grid. The solver does not minimize cuts or optimize leftover shapes. One-turn suggestions test one locked group at a time and may stop at the area floor.</p>`);
}
function edit(kind){
  const b=kind==='fresh'?job.fresh:kind==='scrap'?{w:12,h:8}:job.scraps[active];
  const head={fresh:'New sheet size',scrap:'Add a scrap',size:'Edit '+sheet(job,active),rename:'Rename project',unit:'Set units'}[kind];
  let body='';
  if(kind==='rename')body=`<label>Project name<input name="title" value="${esc(job.title)}" maxlength="48" required autofocus></label>`;
  else if(kind==='unit')body=`<label>Grid unit<select name="unit"><option value="cm" ${job.unit==='cm'?'selected':''}>Centimeters</option><option value="in" ${job.unit==='in'?'selected':''}>Inches</option></select></label><p>All measurements keep their numbers. For example, 4 cm becomes 4 inches.</p>`;
  else body=`<div class="sizes"><label>Width (${job.unit})<input name="w" type="number" min="1" max="32" value="${b.w}" required autofocus></label><span>×</span><label>Height (${job.unit})<input name="h" type="number" min="1" max="32" value="${b.h}" required></label></div>
    <p>${kind==='fresh'?'Every new sheet uses these dimensions. Use only the area you can cut from.':kind==='size'?'The top left stays fixed. Damage outside a smaller new boundary will be cropped.':'Enter the outer dimensions. You can mark unusable squares on the mat.'}</p>`;
  const remove=kind==='size'&&job.scraps.length>1?`<button type="button" class="plain danger" data-cmd="deleteScrap">${icon('bin')} Remove</button>`:'';
  dialog(head,`<form id="editForm">${body}<p id="formError" class="danger" role="alert"></p><div class="formline">${remove}<div class="spacer"></div><button type="button" class="outline" data-cmd="close">Cancel</button><button class="primary" type="submit">${kind==='scrap'?'Add scrap':'Apply'}</button></div></form>`,'compact');
  $('#editForm').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const next=copy(job);
    let bIndex=active;
    if(kind==='rename')next.title=data.get('title');
    else if(kind==='unit')next.unit=data.get('unit');
    else{
      const w=Number(data.get('w')),h=Number(data.get('h'));
      if(kind==='fresh')next.fresh={w,h};
      if(kind==='scrap'){bIndex=job.scraps.length;next.scraps.push({w,h,blocked:[]});}
      if(kind==='size'){
        const blocked=b.blocked.filter(c=>c%b.w<w&&Math.floor(c/b.w)<h).map(c=>Math.floor(c/b.w)*w+c%b.w);
        next.scraps[active]={w,h,blocked};
      }
    }
    try{commit(next,{active:bIndex});close();}
    catch(err){$('#formError').textContent=err.message;}
  };
}
function projects(){
  const desc=['One turn can keep a sheet unopened','Mix two scraps and allow turns','A small example you can check by eye','Start with one clean scrap'];
  dialog('Choose a project',`<p>Try a sample or start a new cut list. You can undo a switch. Save edits to keep them after closing the page.</p>
    <div class="sample-list">${samples.map((s,i)=>`<button class="sample" data-cmd="sample" data-index="${i}">
      <span class="mini">${i===3?icon('plus'):draw(s,Engine.solve(s),0,{light:true})}</span><span><b>${esc(s.title)}</b><small>${desc[i]}</small></span>${icon('next')}</button>`).join('')}</div>`);
}
let guideIndex=0;
function guidePage(j,r,i,print=false) {
  const b=paper(j,i), pieces=r.placements.filter(c=>c.board===i).sort((a,b)=>a.y-b.y || a.x-b.x);
  return `<section class="guidepage ${pieces.length>12?'dense':''}">
    <div class="guideheading"><div><div class="kicker">${esc(j.title)}</div><h3>${sheet(j,i)} · ${dims(b)} ${j.unit}</h3></div>${print?'<strong>Sparecut</strong>':`<button class="outline small" data-cmd="svg">${icon('save')} Save SVG</button>`}</div>
    <div class="guidegrid"><div><div class="guideboard">${draw(j,r,i,{light:true})}</div>
    <p class="subtle">Map is a diagram. Hatched cells are unavailable. ${print?'':`The SVG uses physical ${j.unit} units.`}</p></div>
    <div><p>Measure from the <b>top left</b> in ${j.unit}. The dimensions already include each turn.</p>
    ${pieces.length?`<table><thead><tr><th>Piece</th><th>Right</th><th>Down</th><th>W × H</th></tr></thead>
    <tbody>${pieces.map(c=>`<tr><td>${ident(c)} ${esc(j.parts[c.part].name)}${c.rotated?' <b>↷ 90°</b>':''}</td><td>${c.x}</td><td>${c.y}</td><td>${dims(c)}</td></tr>`).join('')}</tbody></table>`:'<p>This scrap is unused.</p>'}
    </div></div>
    <p class="guide-note">Check the sheet and allowances before cutting. Edges may touch. Interior cuts may be required. ${print?'Diagram is not to scale.':'Print the SVG at 100% and verify its size with a ruler before using it as a template.'}</p>
  </section>`;
}
function guide(i) {
  const j=job,r=result();
  if(!allowed(r)||preview)return;
  Engine.verify(j,r);
  const n=j.scraps.length+r.fresh;
  guideIndex=i;
  const options=Array.from({length:n},(_,k)=>`<option value="${k}" ${k===i?'selected':''}>${sheet(j,k)} (${k+1}/${n})</option>`).join('');
  dialog('Cut guide',`<div class="guidetools"><select id="guideIndex" aria-label="Sheet in cut guide">${options}</select>
    <button class="primary" data-cmd="print">${icon('print')} Print guide</button></div>${guidePage(j,r,i)}`,'large');
  $('#guideIndex').onchange=e=>{guide(Number(e.target.value));$('#guideIndex').focus();};
}
function forPrint(){
  if(!allowed(result())||preview||painting||errorText)return;
  const pages=Array.from(new Set(result().placements.map(c=>c.board))).sort((a,b)=>a-b);
  $('#printout').innerHTML=pages.map(i=>guidePage(job,result(),i,true)).join('');
}
window.addEventListener('beforeprint',forPrint);
window.addEventListener('afterprint',()=>$('#printout').replaceChildren());


let drag=null;
const mat=$('#mat');
function cellAt(e){
  const rect=$('[data-hit]').getBoundingClientRect(), b=paper(job,active);
  const x=Math.floor((e.clientX-rect.left)*b.w/rect.width),y=Math.floor((e.clientY-rect.top)*b.h/rect.height);
  return x>=0&&y>=0&&x<b.w&&y<b.h?{x,y}:null;
}
function cursor(c,speak=false){
  const b=paper(painting?brush:job,active);
  const x=Math.max(0,Math.min(c.x,b.w-1)),y=Math.max(0,Math.min(c.y,b.h-1));
  const el=$('[data-cursor]'),u=Number($('[data-hit]').dataset.u);
  focusCell={x,y};
  el.setAttribute('x',x*u);
  el.setAttribute('y',y*u);
  el.setAttribute('visibility','visible');
  if(speak){
    const p=pieceAt({x,y});
    const state=b.blocked?.includes(y*b.w+x)?'marked':p&&!painting?tag(p)+' '+job.parts[p.part].name:'free';
    $('#liveCell').textContent=`${x} right, ${y} down, ${state}.`;
  }
}
function mark(c,mode) {
  const b=brush.scraps[active],v=c.x+b.w*c.y,exists=b.blocked.includes(v);
  const add=mode??!exists;
  if(add!==exists){
    b.blocked=add?b.blocked.concat(v):b.blocked.filter(i=>i!==v);
    $('#drawing').innerHTML=draw(brush,null,active,{paint:true});
    $('#marked').textContent=b.blocked.length+' marked';
  }
  cursor(c);
  return add;
}
function pieceAt(c){
  return result()?.placements.find(p=>p.board===active&&c.x>=p.x&&c.x<p.x+p.w&&c.y>=p.y&&c.y<p.y+p.h);
}
function pick(c){
  const p=pieceAt(c);
  selected=p&&tag(p)!==selected?tag(p):'';
  focusCell=c;
  renderBoard();
  if(p)note(tag(p)+', '+job.parts[p.part].name+', '+p.x+' right and '+p.y+' down.');
}
mat.addEventListener('pointerdown',e=>{
  if(e.button!==0||drag)return;
  const c=cellAt(e);if(!c)return;
  if(painting){
    e.preventDefault();
    mat.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,last:c,mode:mark(c)};
  }else if(e.pointerType!=='touch')pick(c);
});
mat.addEventListener('click',e=>{
  if(!painting&&e.pointerType==='touch'){const c=cellAt(e);if(c)pick(c);}
});
mat.addEventListener('pointermove',e=>{
  if(!painting)return;
  const c=cellAt(e);
  if(!c)return;
  if(!drag){cursor(c);return;}
  if(drag.id!==e.pointerId)return;
  const dx=c.x-drag.last.x,dy=c.y-drag.last.y,steps=Math.max(Math.abs(dx),Math.abs(dy));
  for(let i=1;i<=steps;i++)mark({x:drag.last.x+Math.round(dx*i/steps),y:drag.last.y+Math.round(dy*i/steps)},drag.mode);
  drag.last=c;
});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])mat.addEventListener(ev,()=>drag=null);
mat.addEventListener('pointerleave',()=>{if(!drag)$('[data-cursor]')?.setAttribute('visibility','hidden');});
mat.addEventListener('blur',()=>{$('[data-cursor]')?.setAttribute('visibility','hidden');});
mat.addEventListener('keydown',e=>{
  const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  const c=focusCell||{x:0,y:0};
  if(dir){e.preventDefault();cursor({x:c.x+dir[0],y:c.y+dir[1]},true);}
  if(e.key===' '||e.key==='Enter'){
    e.preventDefault();
    if(painting){mark(c);cursor(c,true);}
    else pick(c);
  }
});
function navigateHistory(back){
  const from=back?undo:redo, to=back?redo:undo;
  if(!from.length||preview||painting)return;
  to.push(copy(job));
  commit(from.pop(),{history:true});
}
function finishBrush(save){
  const keep=active;
  painting=false;drag=null;focusCell=null;
  if(save)commit(brush,{active:keep});
  else render();
  brush=null;
}
function handle(cmd,el) {
  const i=Number(el.dataset.index),next=copy(job);
  if(errorText&&!['resetInput','undo','redo','open','samples','sample','help','close','remove'].includes(cmd)){toast('Correct the invalid row or restore the last valid values.');return;}
  switch(cmd){
    case 'resetInput': commit(job);break;
    case 'undo': navigateHistory(true);break;
    case 'redo': navigateHistory(false);break;
    case 'sheet':active=i;selected='';focusCell=null;renderSheets();renderBoard();$('#tabs .current').focus({preventScroll:true});break;
    case 'clearFocus':selected='';focusCell=null;renderBoard();break;
    case 'add':
      next.parts.push({name:'Piece '+symbol(job.parts.length),w:3,h:2,count:1,turn:'locked'});
      commit(next);$('.cut-row:last-child .name').select();break;
    case 'remove':
      next.parts.splice(Number(el.closest('.cut-row').dataset.id),1);commit(next);break;
    case 'preview':
      preview=true;active=output.alternative.turned.board;selected='';focusCell=null;
      render();$('[data-cmd="accept"]').focus({preventScroll:true});
      note('Preview. Use Apply turn to keep this layout.');break;
    case 'cancelPreview':
      preview=false;active=0;selected='';focusCell=null;render();$('[data-cmd="preview"]').focus({preventScroll:true});break;
    case 'accept':{
      const alt=output.alternative;
      commit(alt.job,{turn:tag(alt.turned),active:alt.turned.board});
      toast(`Up to one ${job.parts[alt.index].name} can turn. Undo to restore the lock.`);break;
    }
    case 'deeper':extended=true;calculate();break;
    case 'size':edit(active>=job.scraps.length?'fresh':'size');break;
    case 'unit':case 'rename':case 'fresh':case 'scrap':edit(cmd);break;
    case 'deleteScrap':next.scraps.splice(active,1);close();commit(next,{active:0});break;
    case 'samples':projects();break;
    case 'sample':close();commit(samples[i],{active:0});break;
    case 'help':help();break;
    case 'proof':proof();break;
    case 'guide':guide(active);break;
    case 'paint':brush=copy(job);painting=true;selected='';focusCell={x:0,y:0};render();mat.focus({preventScroll:true});break;
    case 'clear':brush.scraps[active].blocked=[];renderBoard();break;
    case 'donePaint':finishBrush(true);break;
    case 'cancelPaint':finishBrush(false);break;
    case 'save':
      download(JSON.stringify(job,null,2)+'\n','application/json',dataURI(job.title,'json'));
      toast('Project file prepared. Keep the download to reopen this cut list.');break;
    case 'open':$('#file').click();break;
    case 'svg':
      download(draw(job,result(),guideIndex,{standalone:true}),'image/svg+xml',dataURI(job.title+' '+sheet(job,guideIndex),'svg'));break;
    case 'print':
      Engine.verify(job,result());
      close();forPrint();window.print();break;
    case 'close':close();break;
  }
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-cmd]');
  if(!btn||btn.disabled)return;
  try{handle(btn.dataset.cmd,btn);}catch(err){toast(err.message);}
});
document.addEventListener('keydown',e=>{
  if(modal.open)return;
  if(e.key==='Escape'){
    if(painting)finishBrush(false);
    else if(preview)handle('cancelPreview',document.body);
    else if(selected){selected='';focusCell=null;renderBoard();}
  }
  if(e.target.matches('input,select,textarea'))return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();navigateHistory(!e.shiftKey);
  }
});
$('#file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>65536)throw new Error('Project files must be 64 KiB or smaller.');
    const next=Engine.normalize(JSON.parse(await file.text()));
    commit(next,{active:0});
    toast('Opened '+job.title+'.');
  }catch(err){toast('Could not open project. '+(err instanceof SyntaxError?'Expected a JSON file.':err.message));}
});
calculate();
