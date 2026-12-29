/* One vector drawing drives the interactive mat, guide, print and SVG files. */
(function(root){
  'use strict';
  const colors = ['#fe906a','#e3f976','#c1adff','#9ce6d6','#ffaec6','#a8d3ff'];
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const paper = (j,i) => j.scraps[i] || j.fresh;
  const sheet = (j,i) => i<j.scraps.length ? 'Scrap '+(i+1) : 'New '+(i-j.scraps.length+1);
  const dims = p => p.w+' × '+p.h;
  const digits = x => Number(x.toFixed(3));
  let serial=0;
  function draw(j,r,index,{paint=false,standalone=false,light=false,focus='',empty=false}={}) {
    const b=paper(j,index), {w,h}=b;
    const id=standalone?'map':'map'+(++serial);
    const u=Math.min(586/w,390/h);
    const W=w*u,H=h*u;
    const left=standalone ? 0:32,top=standalone?0:30;
    const view=standalone ? '0 0 '+W+' '+H : '0 0 '+(W+52)+' '+(H+50);
    const ink='#272232', rule=light?'#43554f':'#eef6df';
    const dimsAttr=standalone?' width="'+w+j.unit+'" height="'+h+j.unit+'"':'';
    const pieces=(r?.placements||[]).filter(c=>c.board===index);
    const name=sheet(j,index)+', '+dims(b)+' '+j.unit+', '+pieces.length+' pieces, '+(b.blocked?.length||0)+' marked cells';
    const font="Avenir Next,Segoe UI,Helvetica,Arial,sans-serif";
    const tag=root.Sparecut.tag;
    let svg='<svg xmlns="http://www.w3.org/2000/svg"'+dimsAttr+' viewBox="'+view+'" role="img" aria-labelledby="'+id+'-title" style="font-family:'+font+'"><title id="'+id+'-title">'+esc(name)+'</title>';
    svg+='<defs><pattern id="'+id+'-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(34)"><rect width="10" height="10" fill="#e7dcca"/><rect width="3" height="10" fill="#867966"/></pattern>';
    svg+='<pattern id="'+id+'-grid" width="'+u+'" height="'+u+'" patternUnits="userSpaceOnUse"><path d="M 0 '+u+' V0 H'+u+'" fill="none" stroke="#88978b" stroke-width="1.2" opacity=".58"/></pattern></defs>';
    svg+='<g transform="translate('+left+','+top+')">';
    if(!standalone) {
      const step=u>=20?1:u>=11?2:4;
      const type=' fill="'+rule+'" font-size="13" font-weight="600" text-anchor="middle"';
      for(let x=0;x<=w;x++){
        const label=x%step===0 && (w-x>=step||w===x) || x===w;
        svg+='<path d="M'+x*u+' -3v-'+(label?5:2)+'" stroke="'+rule+'" opacity=".7"/>';
        if(label) svg+='<text x="'+x*u+'" y="-13"'+type+'>'+x+'</text>';
      }
      for(let y=1;y<=h;y++){
        const label=y%step===0 && (h-y>=step||h===y) || y===h;
        svg+='<path d="M-3 '+y*u+'h-'+(label?5:2)+'" stroke="'+rule+'" opacity=".7"/>';
        if(label)svg+='<text y="'+(y*u+4)+'" x="-19"'+type+'>'+y+'</text>';
      }
    }
    const box=' width="'+W+'" height="'+H+'"';
    svg+='<rect'+box+' fill="#fffdf4"/>';
    if(!empty) svg+='<path d="'+(b.blocked||[]).map(i=>'M'+(i%w*u)+' '+(Math.floor(i/w)*u)+'h'+u+'v'+u+'h-'+u+'z').join('')+'" fill="url(#'+id+'-hatch)"/>';
    svg+='<rect'+box+' fill="url(#'+id+'-grid)"/>';
    if(!paint && !empty) for (const c of pieces) {
      const ww=c.w*u, hh=c.h*u, t=tag(c);
      const label=t+' '+j.parts[c.part].name+', '+dims(c)+' '+j.unit+(c.rotated?', turned 90 degrees':'');
      svg+='<g transform="translate('+c.x*u+','+c.y*u+')" data-piece="'+t+'" opacity="'+(focus&&t!==focus?'.46':'1')+'"><title>'+esc(label)+'</title>';
      svg+='<rect width="'+ww+'" height="'+hh+'" fill="'+colors[c.part]+'" stroke="'+ink+'" stroke-width="1.35"/>';
      if(Math.min(ww,hh)>45 && !standalone){
        svg+='<rect x="5" y="5" width="'+(ww-10)+'" height="'+(hh-10)+'" fill="none" stroke="'+ink+'" opacity=".31" stroke-dasharray="3 4"/>';
      }
      const size=Math.min(30,ww/(t.length*.72+(c.rotated?1.25:.55)),hh*.55);
      if(size>=6) {
        const subtitle=hh>=57 && ww>=61;
        const cy=hh/2+(subtitle?-9:0);
        svg+='<text fill="'+ink+'" text-anchor="middle" font-weight="750" font-size="'+digits(size)+'" x="'+(ww/2)+'" y="'+(cy+size*.34)+'">'+t+(c.rotated?' ↷':'')+'</text>';
        if(subtitle)svg+='<text fill="'+ink+'" text-anchor="middle" font-weight="550" font-size="'+digits(Math.min(16,ww/5.5,hh/4.5))+'" x="'+(ww/2)+'" y="'+(cy+size*.34+20)+'">'+dims(c)+'</text>';
      }
      svg+='</g>';
    }
    svg+='<rect'+box+' fill="none" stroke="'+ink+'" stroke-width="1.4"/>';
    if(!standalone) {
      svg+='<rect data-hit="" width="'+W+'" height="'+H+'" fill="transparent" data-u="'+u+'"/>';
      svg+='<rect data-cursor="" width="'+u+'" height="'+u+'" fill="#fb8044" fill-opacity=".42" stroke="#162d2b" stroke-width="2.5" pointer-events="none" visibility="hidden"/>';
    }
    return svg+'</g></svg>';
  }
  root.Paper={colors,esc,paper,sheet,dims,draw};
})(globalThis);
