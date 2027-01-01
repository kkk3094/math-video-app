'use strict';
const $=s=>document.querySelector(s),N=window.Android;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const el=(tag,props,...kids)=>{const e=Object.assign(document.createElement(tag),props||{});for(const k of kids)if(k!=null)e.append(k);return e};
const btn=(text,fn,cls)=>el('button',{textContent:text,className:cls||'',onclick:fn});
const COLORS=['#111111','#ffffff','#6d28d9','#1d4ed8','#0284c7','#06b6d4','#0f766e','#15803d','#65a30d','#fde047','#ca8a04','#ea580c','#dc2626','#be185d','#ec4899','#a855f7','#7c2d12','#475569','#94a3b8','#67e8f9'];
const FONTS={'Default':'system-ui','Arial':'Arial_','Times New Roman':'Times_','Calibri':'Calibri_','Courier':'Courier_','Comic Sans':'Comic_','Poppins':'Poppins_','Montserrat':'Montserrat_','Lora':'Lora_','Anton (heavy)':'Anton_','Handwriting':'cursive'};
const ANIMS=[['none','None'],['fade','Fade in'],['zoom','Zoom in'],['right','Slide in from right'],['left','Slide in from left']];
const TABS=[['mcq','☑','Quiz'],['solve','✎','Solve'],['text','🅣','Text'],['media','🖼','Media'],['voice','🎙','Audio'],['bg','▦','Back'],['video','⚙','Video']];
const PATTERNS=['grid','ruled','dots','graph','diagonal','notebook','diamond','triangle','columns','checker','plus','none'];
const PAPERS=[['#ffffff','#c3d0f5'],['#fdf6e3','#d9c49a'],['#173b2f','#3f6b5a'],['#101a35','#2c3f6e'],['#fff0f5','#f5b8cf'],['#ecfdf5','#a7e3c4']];

let db=null,projects=[],P=null,V=null,pi=0,t=0,tab='text',sel=null,hits=[],selClip=null,playing=null,exporting=false,scrub=false;
const stage=$('#stage'),ctx=stage.getContext('2d');

/* ---------- small dialogs (no browser pop-ups) ---------- */
function modal(build){return new Promise(res=>{const box=$('#box'),close=v=>{$('#modal').classList.add('hide');box.innerHTML='';modal.cancel=null;res(v)};modal.cancel=()=>close(null);box.innerHTML='';build(box,close);$('#modal').classList.remove('hide')})}
const ask=(msg,value)=>modal((b,done)=>{const i=el('input',{type:'text',value:value||''});b.append(el('p',{textContent:msg}),i,el('div',{className:'row'},btn('Cancel',()=>done(null)),btn('OK',()=>done(i.value.trim()||null),'pri')))});
const sure=(msg,yes)=>modal((b,done)=>b.append(el('p',{textContent:msg}),el('div',{className:'row'},btn('Cancel',()=>done(false)),btn(yes||'Delete',()=>done(true),'pri'))));
const tell=msg=>modal((b,done)=>b.append(el('p',{textContent:msg}),el('div',{className:'row'},btn('OK',()=>done(),'pri'))));
let toastT;function toast(msg){const e=$('#toast');e.textContent=msg;e.classList.remove('hide');clearTimeout(toastT);toastT=setTimeout(()=>e.classList.add('hide'),1800)}

/* ---------- storage: projects and big files are kept separately ---------- */
const mediaId=new WeakMap(),stored=new Set();
const idOf=b=>{if(!mediaId.has(b))mediaId.set(b,uid());return mediaId.get(b)};
function openDB(){return new Promise(res=>{try{const r=indexedDB.open('myreels',1);r.onupgradeneeded=()=>{r.result.createObjectStore('p',{keyPath:'id'});r.result.createObjectStore('m')};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}})}
const walk=(o,fn)=>o instanceof Blob?fn(o):Array.isArray(o)?o.map(v=>walk(v,fn)):o&&typeof o==='object'?Object.keys(o).reduce((n,k)=>(n[k]=walk(o[k],fn),n),{}):o;
const revive=(o,map)=>o&&o.__m?map.get(o.__m)||null:Array.isArray(o)?o.map(v=>revive(v,map)):o&&typeof o==='object'?Object.keys(o).reduce((n,k)=>(n[k]=revive(o[k],map),n),{}):o;
let warned=false;const noSave=()=>{if(!warned){warned=true;toast('Could not save. Free some phone storage.')}};
function put(p){if(!db)return noSave();try{const add=[],data=walk(p,b=>{const id=idOf(b);if(!stored.has(id))add.push([id,b]);return {__m:id}}),tx=db.transaction(['p','m'],'readwrite');
  add.forEach(([id,b])=>tx.objectStore('m').put(b,id));tx.objectStore('p').put(data);tx.oncomplete=()=>add.forEach(([id])=>stored.add(id));tx.onerror=tx.onabort=noSave}catch(e){noSave()}}
function remove(id){if(db)try{db.transaction('p','readwrite').objectStore('p').delete(id)}catch(e){}}
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=rej});
async function loadAll(){if(!db)return [];const list=await req(db.transaction('p').objectStore('p').getAll()),store=db.transaction('m').objectStore('m'),keys=await req(store.getAllKeys()),map=new Map(),used=new Set(),find=o=>{if(o&&typeof o==='object'){if(o.__m)used.add(o.__m);else Object.values(o).forEach(find)}};find(list);
  for(const k of keys){if(used.has(k)){const b=await req(db.transaction('m').objectStore('m').get(k));mediaId.set(b,k);stored.add(k);map.set(k,b)}else db.transaction('m','readwrite').objectStore('m').delete(k)}
  return list.map(p=>revive(p,map))}

let saveT,histT;
function save(){const p=P;if(!p)return;clearTimeout(saveT);saveT=setTimeout(()=>put(p),500);if(V){clearTimeout(histT);histT=setTimeout(record,450)}}

/* ---------- undo / redo ---------- */
let hist=[],hi=0;
const clone=o=>walk(o,b=>b);
const sig=o=>JSON.stringify(o,(k,v)=>v instanceof Blob?idOf(v):v);
function record(){clearTimeout(histT);if(!V||sig(V)===sig(hist[hi]))return;hist.splice(hi+1);hist.push(clone(V));if(hist.length>50)hist.shift();hi=hist.length-1;histButtons()}
function histButtons(){$('#undo').disabled=hi<=0;$('#redo').disabled=hi>=hist.length-1}
function travel(d){stop();record();const j=hi+d;if(j<0||j>=hist.length)return;const id=sel&&sel.item&&sel.item.id,key=sel&&sel.key;hi=j;Object.assign(V,clone(hist[hi]));pi=Math.min(pi,V.pages.length-1);
  const it=id&&V.pages[pi].items.find(x=>x.id===id);sel=it?{key:it.id,item:it}:key&&!id?{key}:null;selClip=null;t=Math.min(t,total());put(P);histButtons();refresh()}

/* ---------- media ---------- */
const urls=new WeakMap(),url=b=>{if(!urls.has(b))urls.set(b,URL.createObjectURL(b));return urls.get(b)};
const imgs=new Map(),vids=new Map(),auds=new Map();
function img(blob){if(!blob)return null;let i=imgs.get(blob);if(!i){i=new Image();i.ready=new Promise(r=>{i.onload=()=>{r();redraw()};i.onerror=r});i.src=url(blob);imgs.set(blob,i)}return i.complete&&i.naturalWidth?i:null}
/* recordings made in the app do not say how long they are until we jump to the end once */
function vid(blob){let v=vids.get(blob);if(!v){v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
  v.ready=new Promise(r=>{const done=()=>{v.currentTime=.01;r()};v.onloadeddata=()=>{if(isFinite(v.duration))return done();v.ontimeupdate=()=>{v.ontimeupdate=null;done()};v.currentTime=1e7};v.onerror=r;setTimeout(r,8000)});
  v.onseeked=()=>redraw();v.src=url(blob);vids.set(blob,v)}return v}
let redrawT;function redraw(){if(V&&!playing&&!exporting){cancelAnimationFrame(redrawT);redrawT=requestAnimationFrame(draw)}}
const seek=(v,s)=>new Promise(r=>{if(Math.abs(v.currentTime-s)<.015&&!v.seeking)return r();const done=()=>{v.removeEventListener('seeked',done);r()};v.addEventListener('seeked',done);v.currentTime=s;setTimeout(done,3000)});
let AC;const audio=()=>AC||(AC=new (window.AudioContext||window.webkitAudioContext)());
/* one decode per file, even when many pieces ask at once */
function decode(blob){let p=auds.get(blob);if(!p){p=new Response(blob).arrayBuffer().then(a=>audio().decodeAudioData(a));auds.set(blob,p);p.catch(()=>auds.delete(blob))}return p}

/* change speed without changing the pitch; works in small steps so the app never freezes */
const stretched=new Map();
function voice(c){const speed=c.speed||1,key=idOf(c.blob)+'|'+c.in+'|'+c.out+'|'+speed;let p=stretched.get(key);
  if(!p){p=(async()=>{const b=await decode(c.blob);if(speed===1)return {buf:b,off:c.in,len:c.out-c.in};
    const r=b.sampleRate,src=b.getChannelData(0).subarray(Math.floor(c.in*r),Math.floor(c.out*r)),size=Math.round(r*.04)&~1,hop=size/2,len=Math.max(size,Math.floor(src.length/speed)),y=new Float32Array(len+size);let prev=0,clock=Date.now();
    for(let o=0,k=0;o<len;o+=hop,k++){let at=Math.round(k*hop*speed);if(k){const want=prev+hop;let best=-1e18,pick=at;for(let d=-hop/4;d<=hop/4;d+=8){const s=Math.round(at+d);if(s<0||s+hop>src.length)continue;let sum=0;for(let j=0;j<hop;j+=8)sum+=src[s+j]*(src[want+j]||0);if(sum>best){best=sum;pick=s}}at=pick}
      for(let j=0;j<size;j++){const w=k||j>=hop?.5-.5*Math.cos(2*Math.PI*j/size):1;y[o+j]+=(src[at+j]||0)*w}prev=at;
      if(Date.now()-clock>30){await new Promise(z=>setTimeout(z));clock=Date.now()}}
    const out=audio().createBuffer(1,len,r);out.getChannelData(0).set(y.subarray(0,len));return {buf:out,off:0,len:out.duration}})();
    stretched.set(key,p);p.catch(()=>stretched.delete(key))}
  return p}
const peakCache=new Map(),PEAKS=20;
function peaks(blob){let p=peakCache.get(blob);if(!p){p=decode(blob).then(b=>{const a=b.getChannelData(0),n=Math.floor(b.sampleRate/PEAKS),out=new Float32Array(Math.ceil(a.length/n));for(let i=0;i<a.length;i+=64){const k=i/n|0,v=Math.abs(a[i]);if(v>out[k])out[k]=v}return out});peakCache.set(blob,p)}return p}

/* ---------- model ---------- */
const rich=o=>Object.assign({text:'',st:[],size:44,color:'#111111',font:'Default',bold:false,italic:false,underline:false,align:'center'},o);
const bgDefault=()=>({paper:'#ffffff',line:'#c3d0f5',pattern:'grid',cell:45,img:null,zoom:100,fade:30});
const mcDefault=()=>({q:rich({text:'If 2x + 5 = 15, what is x?',size:40,bold:true,color:'#111111'}),opt:rich({size:34,align:'left'}),x:.5,y:.11,w:84,h:100,fill:'#ffffff',qfill:'#ede9fe',ok:'#16a34a',anim:'fade',from:'prev',delay:0,dur:0});
const solDefault=()=>Object.assign(rich({text:'2x + 5 = 15\n2x = 15 − 5\n2x = 10\nx = 5',color:'#6d28d9'}),{x:.5,y:null,w:88,fill:'transparent',anim:'none',from:'prev',delay:1,dur:0});
const timerDefault=()=>({on:true,sec:5,color:'#ea580c',size:14,x:.5,y:.9,tick:true,delay:0});
const newPage=()=>({id:uid(),v:4,mcq:true,opts:['3','5','7','10'],correct:1,mc:mcDefault(),timer:timerDefault(),sol:solDefault(),gap:1,extra:1,bg:bgDefault(),items:[]});
const newVideo=name=>({id:uid(),name,ratio:'9:16',transition:'fade',lead:0,tail:0,pen:'pencil',pages:[newPage()],clips:[]});
const nextN=p=>p.items.reduce((n,m)=>Math.max(n,m.n||0),0)+1;
const textItem=o=>Object.assign(rich({color:'#111111'}),{id:uid(),type:'text',x:.5,y:.7,w:.75,rot:0,from:'prev',delay:.5,dur:0,anim:'none',hand:true,fill:'transparent',text:'Your text'},o);
const mediaItem=(type,blob,o)=>Object.assign({id:uid(),type,blob,x:.5,y:.6,w:.6,rot:0,from:'page',delay:0,dur:0,anim:'none',shape:'none',cl:0,cr:0,ct:0,cb:0,vol:100,top:false,flip:false},o);
/* bring videos made with earlier versions up to date */
const OLDFONT={Serif:'Times New Roman',Typewriter:'Courier',Handwriting:'Handwriting',Casual:'Comic Sans',Narrow:'Calibri'};
function toV3(o){if(o.items)return o;const g={id:o.id,title:o.title,lines:o.lines,color:o.color,size:Math.round((o.size||6)*7.2),font:OLDFONT[o.font]||'Default',bold:!!o.bold,textY:o.textY,extra:o.extra,mcq:o.mcq,opts:o.opts,correct:o.correct,items:[],
    mc:{x:o.mcqX==null?.5:o.mcqX,w:Math.round((o.mcqW||.8)*100),h:Math.round((o.mcqH||1)*100)},timer:{on:o.timerOn,sec:o.timerSec,color:o.timerColor,size:o.timerSize,x:o.timerX,y:o.timerY,tick:o.tick}};
  const bg={white:['#ffffff','#c3d0f5','none'],grid:['#ffffff','#c3d0f5','grid'],cream:['#fdf6e3','#d9c49a','none'],black:['#173b2f','#3f6b5a','none'],image:['#ffffff','#c3d0f5','none']}[o.bg]||['#ffffff','#c3d0f5','grid'];
  g.bg=Object.assign(bgDefault(),{paper:bg[0],line:bg[1],pattern:bg[2],img:o.bg==='image'?o.bgImg:null});
  (o.imgs||[]).forEach(m=>g.items.push({id:uid(),type:'image',blob:m.blob,x:m.x,y:m.y,w:m.w}));
  (o.texts||[]).forEach(x=>g.items.push({id:uid(),type:'text',text:x.s,x:x.x,y:x.y,w:x.w,size:Math.round(x.size*7.2),color:x.color,bold:x.bold,font:OLDFONT[x.font]||'Default'}));return g}
function toV4(o){if(o.v===4)return o;const g=newPage(),m=o.mc||{},style={font:o.font||'Default'};
  Object.assign(g,{id:o.id||uid(),mcq:o.mcq,opts:o.opts,correct:o.correct,extra:o.extra==null?1:o.extra});Object.assign(g.timer,o.timer||{});g.bg=Object.assign(bgDefault(),o.bg||{});
  Object.assign(g.mc.q,style,{text:o.mcq?o.title||'':''});Object.assign(g.mc.opt,{font:m.font||'Default',bold:!!m.bold,italic:!!m.italic,size:m.size||34,color:m.text||'#111111',align:m.align||'left'});
  Object.assign(g.mc,{x:m.x==null?.5:m.x,w:m.w||84,h:m.h||100,fill:m.fill||'#ffffff',ok:m.ok||'#16a34a'});
  const lines=String(o.lines||'').split('\n').map(s=>s.split('|')[0].trim()).join('\n');
  Object.assign(g.sol,style,{text:(!o.mcq&&o.title?o.title+'\n':'')+lines,color:o.color||'#6d28d9',size:o.size||44,bold:!!o.bold,italic:!!o.italic,align:o.align||'center'});
  g.items=(o.items||[]).map((x,i)=>Object.assign(x.type==='text'?textItem():mediaItem(x.type,x.blob),{from:'page',delay:0},x,{n:i+1}));return g}
function fix(p){p.videos.forEach(v=>{v.lead=v.lead||0;v.tail=v.tail||0;if(v.pen===true||v.pen===undefined)v.pen='pencil';if(v.pen===false)v.pen='none';(v.clips||(v.clips=[])).forEach(c=>{c.speed=c.speed||1;c.lane=c.lane||0});v.pages=v.pages.map(o=>toV4(o.v===4?o:toV3(o)))});return p}

/* ---------- timing: every element starts after the one added before it ---------- */
const writeDur=s=>s.trim()?clamp(s.trim().length*.07,.5,4):0;
const paraDur=(s,gap,hand)=>{const a=String(s).split('\n');return a.reduce((n,x)=>n+(hand===false?0:writeDur(x)),0)+gap*(a.length-1)};
function timing(p){const i=V.pages.indexOf(p),lead=i===0?+V.lead||0:0,at={};let cur=lead+.2,end=cur+1;
  const place=(key,o,appear)=>{const start=(o.from==='page'?lead:cur)+(+o.delay||0),finish=start+appear;at[key]={start,finish,stop:o.dur?start+o.dur:1e9};if(o.from!=='page')cur=finish;end=Math.max(end,finish,o.dur?start+o.dur:0);return at[key]};
  let optStart=0,ts=0,reveal=0;const tm=p.timer,quiz=p.mcq;
  if(quiz||tm.on){const o=quiz?p.mc:{from:'prev',delay:0,dur:0},qd=quiz?writeDur(p.mc.q.text):0,start=(o.from==='page'?lead:cur)+(+o.delay||0);
    optStart=start+qd+.2;const optEnd=quiz?optStart+1.5:start;ts=optEnd+(+tm.delay||0);reveal=tm.on?ts+Math.max(1,+tm.sec||1):optEnd+1;place(quiz?'mcq':'timer',o,reveal+.8-start);at.optEnd=optEnd}
  if(p.sol.text.trim())place('solve',p.sol,paraDur(p.sol.text,p.gap));
  [...p.items].sort((a,b)=>a.n-b.n).forEach(m=>place(m.id,m,m.type==='text'?paraDur(m.text,p.gap,m.hand)+(m.hand?0:.5):.6));
  end+=Math.max(0,+p.extra||0)+(i===V.pages.length-1?+V.tail||0:0);return {lead,at,optStart,optEnd:at.optEnd||0,ts,reveal,dur:end}}
const pageStart=i=>V.pages.slice(0,i).reduce((s,p)=>s+timing(p).dur,0);
const clipLen=c=>(c.out-c.in)/(c.speed||1);
/* background music never makes the video longer */
const total=()=>Math.max(pageStart(V.pages.length),...V.clips.filter(c=>!c.music).map(c=>c.start+clipLen(c)));
function pageAt(time){let x=0;for(let i=0;i<V.pages.length;i++){const d=timing(V.pages[i]).dur;if(time<x+d-1e-6||i===V.pages.length-1)return [i,time-x];x+=d}}

/* ---------- drawing ---------- */
const font=(px,s)=>`${s.italic?'italic ':''}${s.bold?'700 ':''}${px}px ${FONTS[s.font]||'system-ui'},"Noto Sans Bengali",sans-serif`;
const MARGIN=['m-plain','m-ruled','m-grid','m-dots','m-graph'];
function drawPattern(g,bg,W,H,cell){g.fillStyle='#ffffff';g.fillRect(0,0,W,H);g.fillStyle=bg.paper;g.fillRect(0,0,W,H);const s=Math.max(4,cell),margin=MARGIN.includes(bg.pattern),k=margin?bg.pattern.slice(2):bg.pattern;g.strokeStyle=g.fillStyle=bg.line;g.lineWidth=Math.max(.7,s/30);
  const path=fn=>{g.beginPath();fn();g.stroke()},V_=step=>{for(let x=step;x<W;x+=step){g.moveTo(x,0);g.lineTo(x,H)}},H_=step=>{for(let y=step;y<H;y+=step){g.moveTo(0,y);g.lineTo(W,y)}},D=(step,dir)=>{for(let x=-H;x<W+H;x+=step){g.moveTo(x,0);g.lineTo(x+dir*H,H)}};
  if(k==='grid')path(()=>{V_(s);H_(s)});else if(k==='ruled')path(()=>H_(s));else if(k==='columns')path(()=>V_(s));else if(k==='diagonal')path(()=>D(s,1));else if(k==='diamond')path(()=>{D(s*1.4,1);D(s*1.4,-1)});else if(k==='triangle')path(()=>{H_(s);D(s*1.15,.577);D(s*1.15,-.577)});
  else if(k==='graph'){g.lineWidth=s/60;path(()=>{V_(s/4);H_(s/4)});g.lineWidth=s/22;path(()=>{V_(s);H_(s)})}
  else if(k==='notebook'){path(()=>H_(s));g.strokeStyle='#ef6f6f';path(()=>{g.moveTo(s*1.6,0);g.lineTo(s*1.6,H);g.moveTo(s*1.85,0);g.lineTo(s*1.85,H)})}
  else if(k==='dots')for(let x=s;x<W;x+=s)for(let y=s;y<H;y+=s){g.beginPath();g.arc(x,y,s/14,0,7);g.fill()}
  else if(k==='plus')path(()=>{for(let x=s;x<W;x+=s)for(let y=s;y<H;y+=s){g.moveTo(x-s/8,y);g.lineTo(x+s/8,y);g.moveTo(x,y-s/8);g.lineTo(x,y+s/8)}});
  else if(k==='checker'){g.globalAlpha=.3;for(let x=0;x<W/s;x++)for(let y=0;y<H/s;y++)if((x+y)%2)g.fillRect(x*s,y*s,s,s);g.globalAlpha=1}
  if(margin){g.strokeStyle='#e5484d';g.lineWidth=Math.max(1,Math.min(W,H)/240);path(()=>{g.moveTo(W*.09,0);g.lineTo(W*.09,H);g.moveTo(0,H*.085);g.lineTo(W,H*.085)})}}
function drawBg(g,p,W,H){const b=p.bg,U=Math.min(W,H);drawPattern(g,b,W,H,b.cell*U/720);const i=img(b.img);if(i){const k=Math.max(W/i.width,H/i.height)*b.zoom/100;g.drawImage(i,(W-i.width*k)/2,(H-i.height*k)/2,i.width*k,i.height*k);g.globalAlpha=b.fade/100;g.fillStyle='#fff';g.fillRect(0,0,W,H);g.globalAlpha=1}}
const graphemes=s=>s.match(/\P{M}\p{M}*/gu)||[];
/* lay out text; st[i] holds the extra style of character i; long words break at the edge */
function layout(g,s,maxW,scale){const rows=[];let at=0;
  String(s.text).split('\n').forEach((para,pn)=>{let row={runs:[],w:0,h:0,p:pn};const flush=()=>{if(!row.h)row.h=s.size*scale*1.35;rows.push(row);row={runs:[],w:0,h:0,p:pn}};
    for(const word of para.split(/(\s+)/)){if(!word)continue;const parts=[];let j=0;
      while(j<word.length){const st=(s.st&&s.st[at+j])||null,key=JSON.stringify(st);let k=j+1;while(k<word.length&&JSON.stringify((s.st&&s.st[at+k])||null)===key)k++;
        const o=Object.assign({},s,st),px=o.size*scale,f=font(px,o);g.font=f;const text=word.slice(j,k);parts.push({text,f,px,u:o.underline,color:o.color,w:g.measureText(text).width,h:px*1.35});j=k}
      at+=word.length;const w=parts.reduce((n,r)=>n+r.w,0),space=/^\s+$/.test(word),add=r=>{row.runs.push(r);row.w+=r.w;row.h=Math.max(row.h,r.h)};
      if(!space&&row.w+w>maxW&&row.runs.length)flush();if(space&&!row.runs.length)continue;
      if(!space&&w>maxW){for(const part of parts){g.font=part.f;let buf='';for(const ch of graphemes(part.text)){if(buf&&row.w+g.measureText(buf+ch).width>maxW){add(Object.assign({},part,{text:buf,w:g.measureText(buf).width}));flush();g.font=part.f;buf=''}buf+=ch}if(buf)add(Object.assign({},part,{text:buf,w:g.measureText(buf).width}))}}
      else parts.forEach(add)}
    at++;flush()});
  rows.forEach(r=>{while(r.runs.length&&/^\s+$/.test(r.runs[r.runs.length-1].text))r.w-=r.runs.pop().w});return rows}
const rowsHeight=rows=>rows.reduce((n,r)=>n+r.h,0);
let pens=[];
function writeRows(g,rows,left,y,width,align,prog,time){const all=rows.reduce((n,r)=>n+r.w,0);let done=all*clamp(prog,0,1);g.textAlign='left';g.textBaseline='middle';
  for(const r of rows){const x0=left+(align==='left'?0:align==='right'?width-r.w:(width-r.w)/2),mid=y+r.h/2,part=prog>=1?r.w:Math.min(r.w,done);done-=r.w;y+=r.h;
    if(part<=0&&prog<1)continue;g.save();if(part<r.w){g.beginPath();g.rect(x0-r.h,mid-r.h*.75,r.h+part,r.h*1.5);g.clip();pens.push({x:x0+part,y:mid+Math.sin(time*31)*r.h*.17,size:r.h,m:g.getTransform?g.getTransform():null})}
    let x=x0;for(const run of r.runs){g.font=run.f;g.fillStyle=run.color;g.fillText(run.text,x,mid);if(run.u)g.fillRect(x,mid+run.px*.55,run.w,Math.max(1,run.px*.07));x+=run.w}g.restore()}return y}
/* each line of the source text is written after a pause */
function writeParas(g,rows,text,left,y,width,align,elapsed,gap,hand,time){let t0=0;String(text).split('\n').forEach((para,k)=>{const d=hand===false?0:writeDur(para),prog=elapsed===Infinity?1:d?(elapsed-t0)/d:(elapsed>=t0?1:0);const mine=rows.filter(r=>r.p===k);if(prog>0)writeRows(g,mine,left,y,width,align,prog,time);y+=rowsHeight(mine);t0+=d+gap})}
function drawPen(g,p,type){if(type==='none')return;g.save();if(p.m)g.setTransform(p.m);g.translate(p.x,p.y);g.rotate(.65);const s=p.size*.95;
  const tip=(c,w,h)=>{g.fillStyle=c;g.beginPath();g.moveTo(0,0);g.lineTo(s*w,-s*h);g.lineTo(-s*w,-s*h);g.fill()},bar=(c,w,top,bottom)=>{g.fillStyle=c;g.fillRect(-s*w,-s*top,s*w*2,s*(top-bottom))};
  if(type==='ball'){tip('#64748b',.07,.2);bar('#2563eb',.08,1.05,.2);bar('#1e3a8a',.09,1.18,1.05);bar('#cbd5e1',.025,1.12,.7)}
  else if(type==='marker'){tip('#111827',.09,.16);bar('#475569',.11,.3,.16);bar('#dc2626',.17,1,.3);bar('#7f1d1d',.17,1.2,1)}
  else if(type==='quill'){tip('#111827',.08,.28);g.fillStyle='#f8fafc';g.strokeStyle='#64748b';g.lineWidth=s*.02;g.beginPath();g.moveTo(0,-s*.25);g.quadraticCurveTo(s*.34,-s*.8,0,-s*1.35);g.quadraticCurveTo(-s*.34,-s*.8,0,-s*.25);g.fill();g.stroke();g.beginPath();g.moveTo(0,-s*.25);g.lineTo(0,-s*1.25);g.stroke()}
  else{tip('#1f2937',.09,.22);bar('#f59e0b',.09,1,.22);bar('#ef4444',.09,1.12,1)}g.restore()}
function animate(g,anim,since,cx,cy,W){if(anim==='none'||since>=.5)return;const k=clamp(since/.5,0,1),e=1-Math.pow(1-k,3);g.globalAlpha=k;
  if(anim==='zoom'){g.translate(cx,cy);g.scale(.3+.7*e,.3+.7*e);g.translate(-cx,-cy)}else if(anim==='right')g.translate((1-e)*W,0);else if(anim==='left')g.translate(-(1-e)*W,0)}
function roundRect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function crop(m,sw,sh){let x=sw*m.cl/100,y=sh*m.ct/100,w=sw*(1-(m.cl+m.cr)/100),h=sh*(1-(m.ct+m.cb)/100);if(m.shape==='circle'||m.shape==='square'){const s=Math.min(w,h);x+=(w-s)/2;y+=(h-s)/2;w=h=s}return [x,y,w,h]}

/* time = seconds inside the page; all = show everything (editing) */
function drawPage(g,p,time,all){const W=g.canvas.width,H=g.canvas.height,U=Math.min(W,H),S=U/720,T=timing(p),main=g===ctx;pens=[];
  const hit=(key,cx,cy,w,h,rot,item)=>{if(main)hits.push({key,cx,cy,w,h,rot:rot||0,item})};
  const shown=a=>a&&(all||(time>=a.start&&time<a.stop));
  drawBg(g,p,W,H);
  const media=m=>{const a=T.at[m.id];if(!shown(a))return;let src,sw,sh;if(m.type==='video'){src=vid(m.blob);sw=src.videoWidth;sh=src.videoHeight;if(!sw)return}else{src=img(m.blob);if(!src)return;sw=src.width;sh=src.height}
    const [sx,sy,cw,ch]=crop(m,sw,sh),dw=m.w*W,dh=dw*ch/cw,cx=m.x*W,cy=m.y*H;g.save();if(!all)animate(g,m.anim,time-a.start,cx,cy,W);g.translate(cx,cy);g.rotate(m.rot*Math.PI/180);if(m.flip)g.scale(-1,1);
    if(m.shape==='circle'){g.beginPath();g.arc(0,0,Math.min(dw,dh)/2,0,7);g.clip()}else if(m.shape==='round'){roundRect(g,-dw/2,-dh/2,dw,dh,Math.min(dw,dh)*.14);g.clip()}
    g.drawImage(src,sx,sy,cw,ch,-dw/2,-dh/2,dw,dh);g.restore();hit(m.id,cx,cy,dw,dh,m.rot,m)};
  p.items.filter(m=>m.type!=='text'&&!m.top).forEach(media);
  /* question and options move together */
  const c=p.mc;let below=H*.1;
  if(p.mcq&&T.at.mcq){const a=T.at.mcq,gw=W*c.w/100,gx=clamp(W*c.x-gw/2,0,Math.max(0,W-gw)),px=c.opt.size*S,gap=px*.35,cols=c.w>60&&W>H?2:1,bw=(gw-(cols-1)*gap)/cols,pad=c.q.size*S*.45;
    const qrows=c.q.text?layout(g,c.q,gw-pad*2,S):[],qh=c.q.text?rowsHeight(qrows)+pad*2:0;
    const orows=p.opts.map((o,i)=>{const ok=i===+p.correct&&(all||time>=T.reveal),color=ok&&c.ok!=='transparent'?'#ffffff':c.opt.color;return layout(g,Object.assign({},c.opt,{text:'ABCD'[i]+')  '+o,color,bold:c.opt.bold||ok}),bw-px,S)});
    const bh=Math.max(px*1.7*c.h/100,...orows.map(r=>rowsHeight(r)+px*.35)),n=Math.ceil(4/cols),gh=qh+(qh?gap:0)+n*bh+(n-1)*gap,gy=clamp(H*c.y,0,Math.max(0,H-gh));below=gy+gh+px*.6;
    if(shown(a)){const since=all?Infinity:time-a.start;g.save();if(!all)animate(g,c.anim,since,gx+gw/2,gy+gh/2,W);
      if(qh){g.fillStyle=c.qfill;roundRect(g,gx,gy,gw,qh,px*.4);g.fill();writeParas(g,qrows,c.q.text,gx+pad,gy+pad,gw-pad*2,c.q.align,since,.3,true,time)}
      p.opts.forEach((o,i)=>{const appear=T.optStart+i*.3;if(!all&&time<appear)return;const x=gx+(i%cols)*(bw+gap),yy=gy+qh+(qh?gap:0)+Math.floor(i/cols)*(bh+gap),ok=(all||time>=T.reveal)&&i===+p.correct;
        g.fillStyle=ok?c.ok:c.fill;g.strokeStyle=ok?c.ok:'#94a3b8';g.lineWidth=U/240;roundRect(g,x,yy,bw,bh,bh*.18);g.fill();g.stroke();
        writeRows(g,orows[i],x+px*.5,yy+(bh-rowsHeight(orows[i]))/2,bw-px,c.opt.align,all?1:(time-appear)/.5,time)});
      g.restore();hit('mcq',gx+gw/2,gy+gh/2,gw,gh)}}
  /* solution: wraps inside its box */
  const s=p.sol;if(s.text.trim()&&T.at.solve){const a=T.at.solve,left=clamp(W*(s.x-s.w/200),W*.02,W*.7),width=Math.min(W*s.w/100,W*.98-left),auto=s.y==null,room=H*.97-(auto?below:H*s.y);let k=1,rows=layout(g,s,width,S);
    for(let n=0;n<14&&rowsHeight(rows)>room&&k>.4&&auto;n++){k*=.92;rows=layout(g,Object.assign({},s,{size:s.size*k,st:(s.st||[]).map(x=>x&&x.size?Object.assign({},x,{size:x.size*k}):x)}),width,S)}
    const h=rowsHeight(rows),top=auto?Math.min(below,Math.max(0,H-h-4)):H*s.y;
    if(shown(a)){const since=all?Infinity:time-a.start;g.save();if(!all)animate(g,s.anim,since,left+width/2,top+h/2,W);
      if(s.fill!=='transparent'){g.fillStyle=s.fill;roundRect(g,left-8*S,top-8*S,width+16*S,h+16*S,16*S);g.fill()}
      writeParas(g,rows,s.text,left,top,width,s.align,since,p.gap,true,time);g.restore();hit('solve',left+width/2,top+h/2,width,Math.max(20,h))}}
  for(const m of p.items){if(m.type!=='text')continue;const a=T.at[m.id];if(!shown(a))continue;const w=m.w*W,rows=layout(g,m,w,S),h=rowsHeight(rows),cx=m.x*W,cy=m.y*H,since=all?Infinity:time-a.start;
    g.save();if(!all)animate(g,m.anim,since,cx,cy,W);g.translate(cx,cy);g.rotate(m.rot*Math.PI/180);
    if(m.fill!=='transparent'){g.fillStyle=m.fill;roundRect(g,-w/2-8*S,-h/2-8*S,w+16*S,h+16*S,16*S);g.fill()}
    writeParas(g,rows,m.text,-w/2,-h/2,w,m.align,since,p.gap,m.hand,time);g.restore();hit(m.id,cx,cy,w,h,m.rot,m)}
  p.items.filter(m=>m.type!=='text'&&m.top).forEach(media);
  const tm=p.timer;if(tm.on&&(all||(time>=T.ts&&time<T.reveal))){const sec=Math.max(1,+tm.sec||1),rest=all?sec:clamp(T.reveal-time,0,sec),r=W*tm.size/200,x=tm.x*W,yy=tm.y*H;
    g.beginPath();g.arc(x,yy,r,0,7);g.fillStyle='#fff';g.fill();g.lineWidth=r*.18;g.strokeStyle='#e5e7eb';g.stroke();
    g.beginPath();g.arc(x,yy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*rest/sec);g.strokeStyle=tm.color;g.stroke();
    g.fillStyle=tm.color;g.textAlign='center';g.textBaseline='middle';g.font=font(r*.9,{bold:true});g.fillText(String(Math.ceil(rest)),x,yy);hit('timer',x,yy,r*2,r*2)}
  if(!all&&pens.length)drawPen(g,pens[pens.length-1],V.pen)}

const A=document.createElement('canvas'),B=document.createElement('canvas');
let quality=1;
function setSize(){const q=exporting?quality:.75,[w,h]={'9:16':[720,1280],'16:9':[1280,720],'1:1':[720,720]}[V.ratio].map(n=>Math.round(n*q/2)*2);if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h}}
const videoLen=(v,m)=>isFinite(v.duration)&&v.duration?v.duration:m.len||1;
const videoTime=(T,m,lt)=>clamp(lt-T.at[m.id].start,.01,Math.max(.01,videoLen(vid(m.blob),m)-.05));
const onNow=(T,m,lt)=>lt>=T.at[m.id].start&&lt<T.at[m.id].stop;
function syncVideos(){const [i,lt]=pageAt(t),p=V.pages[i],T=timing(p),live=new Set();
  for(const m of p.items){if(m.type!=='video')continue;const v=vid(m.blob),want=videoTime(T,m,lt);live.add(v);
    if(playing){if(onNow(T,m,lt)&&want<videoLen(v,m)-.1){if(Math.abs(v.currentTime-want)>.35)v.currentTime=want;if(v.paused)v.play().catch(()=>{})}else v.pause()}
    else{v.pause();const s=scrub?want:.01;if(Math.abs(v.currentTime-s)>.05&&!v.seeking)v.currentTime=s}}
  vids.forEach(v=>{if(!live.has(v))v.pause()})}
const editing=()=>!playing&&!exporting&&!scrub;
function paint(i,lt,all){const W=stage.width,H=stage.height,p=V.pages[i];
  if(i>0&&lt<.6&&V.transition!=='none'&&!all){A.width=B.width=W;A.height=B.height=H;const a=A.getContext('2d'),b=B.getContext('2d'),prev=V.pages[i-1];
    drawPage(a,prev,timing(prev).dur-.001,false);drawPage(b,p,lt,false);const k=lt/.6;ctx.clearRect(0,0,W,H);
    if(V.transition==='slide'){ctx.drawImage(A,-W*k,0);ctx.drawImage(B,W*(1-k),0)}else{ctx.drawImage(A,0,0);ctx.globalAlpha=k;const s=V.transition==='zoom'?.5+.5*k:1;ctx.drawImage(B,W*(1-s)/2,H*(1-s)/2,W*s,H*s);ctx.globalAlpha=1}
  }else drawPage(ctx,p,lt,all);
  const L=img(P.logo);if(L){let w=Math.min(W,H)*P.wm/100,h=w*L.height/L.width;if(h>w){w*=w/h;h=w*L.height/L.width}ctx.drawImage(L,W-w-W*.025,W*.025,w,h)}}
function draw(){if(!V)return;setSize();hits=[];const [i,lt]=pageAt(t);if(!exporting)syncVideos();paint(i,lt,editing());drawSel();$('#clock').textContent=t.toFixed(1)+' / '+total().toFixed(1)+'s'}

/* ---------- select, move, resize, rotate ---------- */
const selBox=()=>sel&&hits.find(h=>h.key===sel.key);
const local=(h,x,y)=>{const a=-h.rot*Math.PI/180,dx=x-h.cx,dy=y-h.cy;return [dx*Math.cos(a)-dy*Math.sin(a),dx*Math.sin(a)+dy*Math.cos(a)]};
const world=(h,x,y)=>{const a=h.rot*Math.PI/180;return [h.cx+x*Math.cos(a)-y*Math.sin(a),h.cy+x*Math.sin(a)+y*Math.cos(a)]};
const radius=()=>Math.min(stage.width,stage.height)*.028;
function handles(h){const r=radius(),inside=([x,y])=>[clamp(x,r,stage.width-r),clamp(y,r,stage.height-r)],wide=h.key==='solve'||h.key==='mcq'||(h.item&&h.item.type==='text');
  return {size:inside(world(h,h.w/2,h.h/2)),width:wide?inside(world(h,h.w/2,0)):null,turn:h.item?inside(world(h,0,-h.h/2-r*3)):null}}
function drawSel(){const h=selBox();if(!h||playing||exporting)return;const r=radius(),k=handles(h);ctx.save();ctx.translate(h.cx,h.cy);ctx.rotate(h.rot*Math.PI/180);ctx.setLineDash([r*.6,r*.4]);ctx.lineWidth=r*.2;ctx.strokeStyle='#ff4f8b';ctx.strokeRect(-h.w/2,-h.h/2,h.w,h.h);ctx.restore();
  const dot=([x,y],c,s)=>{ctx.beginPath();ctx.arc(x,y,r*1.1,0,7);ctx.fillStyle=c;ctx.fill();ctx.fillStyle='#fff';ctx.font=`${r*1.5}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s,x,y)};
  dot(k.size,'#ff4f8b','⤡');if(k.width)dot(k.width,'#0ea5e9','↔');if(k.turn)dot(k.turn,'#7c5cff','↻')}
let drag=null;const fingers=new Map();
const pos=e=>{const r=stage.getBoundingClientRect();return [(e.clientX-r.left)*stage.width/r.width,(e.clientY-r.top)*stage.height/r.height]};
function begin(mode,x,y){const h=selBox();if(!h)return;const p=V.pages[pi],o=h.item?Object.assign({},h.item):clone({mc:p.mc,timer:p.timer,sol:p.sol});drag={mode,x,y,h:Object.assign({},h),o,moved:false};
  if(mode==='pinch'){const [a,b]=[...fingers.values()];drag.d=Math.hypot(a[0]-b[0],a[1]-b[1])||1;drag.a=Math.atan2(b[1]-a[1],b[0]-a[0])}}
const scaleStyles=(st,k)=>(st||[]).map(s=>s&&s.size?Object.assign({},s,{size:Math.round(s.size*k)}):s);
function resize(k){const {o}=drag,p=V.pages[pi],m=sel.item;k=Math.max(.15,k);
  if(m){m.w=clamp(o.w*k,.06,1.6);if(m.type==='text'){m.w=Math.min(1,m.w);m.size=Math.round(clamp(o.size*k,10,200));m.st=scaleStyles(o.st,k)}}
  else if(sel.key==='timer')p.timer.size=Math.round(clamp(o.timer.size*k,6,45));
  else if(sel.key==='solve'){p.sol.size=Math.round(clamp(o.sol.size*k,12,120));p.sol.st=scaleStyles(o.sol.st,k)}
  else{p.mc.q.size=Math.round(clamp(o.mc.q.size*k,14,90));p.mc.opt.size=Math.round(clamp(o.mc.opt.size*k,14,80));p.mc.w=Math.round(clamp(o.mc.w*k,35,100))}}
function widen(x,y){const {h,o}=drag,m=sel.item,p=V.pages[pi],[lx]=local(h,x,y),frac=Math.abs(lx)*2/stage.width;
  if(m)m.w=clamp(frac,.12,1);else if(sel.key==='solve'){const left=h.cx-h.w/2;p.sol.w=Math.round(clamp((x-left)/stage.width*100,25,96));p.sol.x=left/stage.width+p.sol.w/200}else p.mc.w=Math.round(clamp(frac*100,35,100))}
const snap=a=>{a=((a%360)+540)%360-180;const q=Math.round(a/45)*45;return Math.round(Math.abs(a-q)<5?q:a)};
stage.onpointerdown=e=>{if(playing||exporting)return;closeSheet();const [x,y]=pos(e);fingers.set(e.pointerId,[x,y]);stage.setPointerCapture(e.pointerId);
  if(fingers.size===2)return begin('pinch',x,y);
  if(scrub){scrub=false;draw()}syncPage();
  const h=selBox();if(h){const k=handles(h),near=c=>c&&Math.hypot(x-c[0],y-c[1])<radius()*2.2;if(near(k.size))return begin('size',x,y);if(near(k.width))return begin('width',x,y);if(near(k.turn))return begin('turn',x,y);
    const [lx,ly]=local(h,x,y);if(Math.abs(lx)<=h.w/2&&Math.abs(ly)<=h.h/2)return begin('move',x,y)}
  const found=[...hits].reverse().find(h=>{const [lx,ly]=local(h,x,y);return Math.abs(lx)<=h.w/2&&Math.abs(ly)<=h.h/2});
  sel=found?{key:found.key,item:found.item}:null;if(found)tab=found.item?(found.item.type==='text'?'text':'media'):found.key==='solve'?'solve':'mcq';selClip=null;refresh()};
stage.onpointermove=e=>{if(!fingers.has(e.pointerId))return;const [x,y]=pos(e);fingers.set(e.pointerId,[x,y]);if(!drag||!sel)return;const {o,h}=drag,m=sel.item,p=V.pages[pi],W=stage.width,H=stage.height;
  if(!drag.moved&&drag.mode!=='pinch'&&Math.hypot(x-drag.x,y-drag.y)<W*.015)return;drag.moved=true;
  if(drag.mode==='pinch'){const [a,b]=[...fingers.values()];if(!b)return;resize(Math.hypot(a[0]-b[0],a[1]-b[1])/drag.d);if(m)m.rot=snap(o.rot+(Math.atan2(b[1]-a[1],b[0]-a[0])-drag.a)*180/Math.PI)}
  else if(drag.mode==='turn')m.rot=snap(Math.atan2(y-h.cy,x-h.cx)*180/Math.PI+90);
  else if(drag.mode==='width')widen(x,y);
  else if(drag.mode==='size')resize(Math.hypot(x-h.cx,y-h.cy)/(Math.hypot(drag.x-h.cx,drag.y-h.cy)||1));
  else{const dx=(x-drag.x)/W,dy=(y-drag.y)/H;if(m){m.x=clamp(o.x+dx,0,1);m.y=clamp(o.y+dy,0,1)}
    else if(sel.key==='solve'){p.sol.x=clamp((h.cx-h.w/2)/W+dx,.02,.7)+p.sol.w/200;p.sol.y=clamp((h.cy-h.h/2)/H+dy,0,.95)}
    else if(sel.key==='timer'){p.timer.x=clamp(o.timer.x+dx,0,1);p.timer.y=clamp(o.timer.y+dy,0,1)}else{p.mc.x=clamp(h.cx/W+dx,0,1);p.mc.y=clamp((h.cy-h.h/2)/H+dy,0,.95)}}
  draw()};
stage.onpointerup=stage.onpointercancel=e=>{fingers.delete(e.pointerId);if(drag){const moved=drag.moved;drag=null;if(moved){save();panel();timeline()}}};

/* ---------- play, sound ---------- */
const playIcon=()=>$('#play').textContent=playing?'❚❚':'▶';
function syncPage(){const i=pageAt(t)[0];if(i!==pi){pi=i;sel=null;pageChips();panel()}}
function stop(){if(!playing)return;const s=playing;playing=null;cancelAnimationFrame(s.raf);s.nodes.forEach(n=>{try{n.stop()}catch(e){}});vids.forEach(v=>v.pause());playIcon();if(s.done)s.done();scrub=true;syncPage();draw()}
const tickTimes=()=>V.pages.reduce((a,p,i)=>{if(p.timer.tick&&p.timer.on){const T=timing(p),base=pageStart(i);for(let x=T.ts;x<T.reveal-.05;x+=1)a.push(base+x)}return a},[]);
async function sounds(){const list=[],end=total();
  for(const c of V.clips){try{const v=await voice(c);if(c.start<end)list.push({at:c.start,buf:v.buf,off:v.off,len:Math.min(v.len,end-c.start),vol:c.vol})}catch(e){}}
  for(let i=0;i<V.pages.length;i++){const p=V.pages[i],T=timing(p),base=pageStart(i);for(const m of p.items){if(m.type!=='video'||!m.vol)continue;try{const b=await decode(m.blob),a=T.at[m.id];list.push({at:base+a.start,buf:b,off:0,len:Math.min(b.duration,Math.min(a.stop,T.dur)-a.start),vol:m.vol/100})}catch(e){}}}
  return list.filter(s=>s.len>0)}
function schedule(ac,list,ticks,from,t0){const nodes=[];
  for(const s of list){if(s.at+s.len<=from)continue;const n=ac.createBufferSource(),g=ac.createGain(),skip=Math.max(0,from-s.at);n.buffer=s.buf;g.gain.value=s.vol;n.connect(g);g.connect(ac.destination);n.start(t0+Math.max(0,s.at-from),s.off+skip,s.len-skip);nodes.push(n)}
  for(const at of ticks){const x=at-from;if(x<0)continue;const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=900;g.gain.setValueAtTime(.15,t0+x);g.gain.exponentialRampToValueAtTime(.001,t0+x+.08);o.connect(g);g.connect(ac.destination);o.start(t0+x);o.stop(t0+x+.1);nodes.push(o)}
  return nodes}
let starting=false;
async function start(opt){opt=opt||{};stop();if(starting)return;starting=true;closeSheet();const from=opt.from!=null?opt.from:(t>=total()-.05?0:t),ac=audio();
  try{await ac.resume();const wait=setTimeout(()=>toast('Preparing sound…'),400);const list=opt.quiet?[]:await sounds();clearTimeout(wait);if(!V)return;const t0=ac.currentTime+.12,end=total();
    const s=playing={nodes:opt.quiet?[]:schedule(ac,list,tickTimes(),from,t0),done:opt.done};playIcon();sel=null;scrub=false;panel();
    (function loop(){if(playing!==s)return;t=Math.min(end,from+Math.max(0,ac.currentTime-t0));syncPage();draw();$('#tl').scrollLeft=t*PX;
      if(t>=end){stop();t=end}else s.raf=requestAnimationFrame(loop)})()}finally{starting=false}}
$('#play').onclick=()=>playing?stop():start();
let recorder=null;
function freeLane(c){let lane=0;while(V.clips.some(o=>o!==c&&o.lane===lane&&c.start<o.start+clipLen(o)-.02&&o.start<c.start+clipLen(c)-.02))lane++;return lane}
async function addClip(blob,name,at,extra){try{const b=await decode(blob);const c=Object.assign({id:uid(),blob,name,start:at,in:0,out:b.duration,vol:1,speed:1,lane:0},extra);c.lane=freeLane(c);V.clips.push(c);selClip=c;sel=null;tab='voice';scrub=true;save();refresh()}catch(e){tell('This audio file cannot be read.')}}
async function record_(){if(recorder){stop();return}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){return tell('Microphone not available. Allow microphone for MyReels in phone settings, or add an audio file.')}
  const at=t>=total()-.05?0:t,chunks=[],mr=new MediaRecorder(stream);recorder=mr;
  mr.ondataavailable=e=>chunks.push(e.data);
  mr.onstop=()=>{stream.getTracks().forEach(x=>x.stop());recorder=null;addClip(new Blob(chunks,{type:mr.mimeType}),'Voice',at)};
  mr.start();await start({from:at,quiet:true,done:()=>mr.state!=='inactive'&&mr.stop()});panel()}
function cut(){stop();const c=[selClip,...V.clips].find(c=>c&&V.clips.includes(c)&&t>c.start+.1&&t<c.start+clipLen(c)-.1);if(!c)return toast('Slide the white line into a sound block first');
  const at=c.in+(t-c.start)*(c.speed||1),d=Object.assign({},c,{id:uid(),start:t,in:at});c.out=at;V.clips.push(d);selClip=d;save();refresh();toast('Cut. Now drag a piece to move it.')}
/* dropping a piece onto others in the same row pushes the later ones along */
function settle(c){const row=V.clips.filter(o=>o.lane===c.lane).sort((a,b)=>(a.start+clipLen(a)/2)-(b.start+clipLen(b)/2));let cur=0;for(const o of row){if(o.start<cur)o.start=cur;cur=o.start+clipLen(o)}}

/* ---------- timeline ---------- */
const PX=34,LANE=28;
function timeline(){const tl=$('#tl');if(!tl.clientWidth)return;const inner=$('#tlin'),half=tl.clientWidth/2,lanes=V.clips.reduce((n,c)=>Math.max(n,c.lane+1),0),keepTop=tl.scrollTop;inner.innerHTML='';inner.style.width=(total()*PX+half*2)+'px';
  inner.style.height=(24+(lanes+(selClip?1:0))*LANE)+'px';tl.style.height=(24+clamp(lanes+(selClip?1:0),1,3)*LANE)+'px';
  V.pages.forEach((p,i)=>inner.append(el('div',{className:'blk pg'+(i===pi?' on':''),textContent:'Page '+(i+1),style:`left:${half+pageStart(i)*PX}px;width:${timing(p).dur*PX-2}px`,onclick:()=>goPage(i)})));
  V.clips.forEach(c=>{const w=Math.max(16,clipLen(c)*PX),picked=c===selClip,d=el('div',{className:'blk vc'+(picked?' sel':'')+(c.music?' music':''),style:`left:${half+c.start*PX}px;width:${w}px;top:${24+c.lane*LANE}px`});
    const cv=el('canvas',{width:Math.min(2000,Math.round(w)),height:24});d.append(cv,el('span',{textContent:(c.music?'♪ ':'')+c.name+(c.speed!==1?' ×'+c.speed:'')}));inner.append(d);
    peaks(c.blob).then(a=>{const g=cv.getContext('2d');g.fillStyle='#fff';for(let x=0;x<cv.width;x+=2){const v=a[Math.floor((c.in+x/cv.width*(c.out-c.in))*PEAKS)]||0;g.fillRect(x,12-v*11,1,v*22+1)}}).catch(()=>{});
    if(!picked){d.onclick=()=>{selClip=c;sel=null;tab='voice';refresh()};return}
    let s=null;d.style.touchAction='none';
    d.onpointerdown=e=>{stop();e.stopPropagation();s={x:e.clientX,y:e.clientY,start:c.start,lane:c.lane,moved:false};d.setPointerCapture(e.pointerId)};
    d.onpointermove=e=>{if(!s)return;const dx=e.clientX-s.x,dy=e.clientY-s.y;if(!s.moved&&Math.hypot(dx,dy)<6)return;s.moved=true;let at=Math.max(0,s.start+dx/PX);
      for(const mark of [0,t])if(Math.abs(at-mark)<.15)at=mark;c.start=at;c.lane=clamp(s.lane+Math.round(dy/LANE),0,lanes);d.style.left=(half+at*PX)+'px';d.style.top=(24+c.lane*LANE)+'px'};
    d.onpointerup=d.onpointercancel=()=>{if(!s)return;const moved=s.moved;s=null;if(moved){settle(c);const used=[...new Set(V.clips.map(o=>o.lane))].sort((a,b)=>a-b);V.clips.forEach(o=>o.lane=used.indexOf(o.lane));save();timeline();draw()}else{selClip=null;refresh()}}});
  tl.scrollLeft=t*PX;tl.scrollTop=keepTop}
/* dragging the timeline while the video plays continues from the new place */
let resume=false,held=false,resumeT,touched=0;
const hold=()=>{held=true;touched=Date.now();if(playing){resume=true;stop()}};
const release=()=>{held=false;touched=Date.now();clearTimeout(resumeT);if(resume)resumeT=setTimeout(()=>{if(!held&&resume){resume=false;if(V)start({from:t})}},350)};
$('#tl').addEventListener('touchstart',hold,{passive:true});$('#tl').addEventListener('mousedown',hold);
['touchend','touchcancel'].forEach(n=>$('#tl').addEventListener(n,release,{passive:true}));window.addEventListener('mouseup',()=>{if(held)release()});
$('#tl').onscroll=()=>{if(playing||exporting||!V||!$('#tl').clientWidth)return;if(!held&&Date.now()-touched>700)return;touched=Date.now();const x=$('#tl').scrollLeft;if(Math.abs(x-t*PX)<2)return;t=clamp(x/PX,0,total());scrub=true;syncPage();redraw();if(resume&&!held)release()};

/* ---------- controls ---------- */
const active=()=>{const e=document.activeElement;return e&&/INPUT|TEXTAREA/.test(e.tagName)&&e.type!=='checkbox'&&e.type!=='range'};
const changed=(rebuild)=>{stop();scrub=false;save();if(!V)return;draw();if(rebuild)panel();clearTimeout(changed.t);changed.t=setTimeout(timeline,250)};
const row=(...kids)=>el('div',{className:'row'},...kids);
const field=(label,control)=>el('div',{className:'f'},el('span',{textContent:label}),control);
function stepper(label,get,set,o){o=o||{};const step=o.step||1,min=o.min!=null?o.min:0,max=o.max!=null?o.max:999,round=v=>Math.round(v*100)/100;
  const i=el('input',{type:'number',inputMode:'decimal',value:round(get())});const apply=v=>{if(isNaN(v))return;v=round(clamp(v,min,max));set(v);changed();return v};
  i.onchange=()=>{const v=apply(parseFloat(i.value));i.value=v==null?round(get()):v};
  const bump=d=>()=>{const v=apply(round(+get()+d*step));i.value=v};return field(label,el('div',{className:'step'},btn('−',bump(-1)),i,btn('+',bump(1))))}
function select(label,options,get,set){const s=el('select');options.forEach(o=>s.add(new Option(Array.isArray(o)?o[1]:o,Array.isArray(o)?o[0]:o)));s.value=get();s.onchange=()=>{set(s.value);changed(true)};return field(label,s)}
function check(label,get,set){const c=el('input',{type:'checkbox',checked:!!get()});c.onchange=()=>{set(c.checked);changed(true)};return el('label',{className:'f'},el('span',{textContent:label}),c)}
function input(label,get,set,area){const e=el(area?'textarea':'input',area?{rows:area}:{type:'text'});e.value=get();e.oninput=()=>{set(e.value);changed()};return el('div',{},el('span',{className:'lbl',textContent:label}),e)}
function hsl2hex(h,s,l){const a=s*Math.min(l,100-l)/10000,f=n=>{const k=(n+h/30)%12,c=l/100-a*Math.max(-1,Math.min(k-3,9-k,1));return Math.round(c*255).toString(16).padStart(2,'0')};return '#'+f(0)+f(8)+f(4)}
function hex2hsl(hex){const n=parseInt(hex.slice(1),16),r=(n>>16)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;let h=0;if(d){h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360}return [Math.round(h),Math.round(d?d/(1-Math.abs(2*l-1))*100:0),Math.round(l*100)]}
const pickColor=from=>modal((box,done)=>{let hex=/^#[0-9a-f]{6}$/i.test(from)?from:'#6d28d9';const v=hex2hsl(hex),view=el('div',{style:'height:50px;border-radius:12px'}),code=el('input',{type:'text',maxLength:7});
  const paintIt=typed=>{view.style.background=hex;if(!typed)code.value=hex};
  const bars=[['Color',360],['Strength',100],['Light',100]].map(([name,max],i)=>{const r=el('input',{type:'range',min:0,max,value:v[i]});r.oninput=()=>{v[i]=+r.value;hex=hsl2hex(...v);paintIt()};box.append(el('span',{className:'lbl',textContent:name}),r);return r});
  code.oninput=()=>{if(/^#[0-9a-f]{6}$/i.test(code.value)){hex=code.value.toLowerCase();hex2hsl(hex).forEach((n,i)=>{v[i]=n;bars[i].value=n});paintIt(true)}};
  box.append(el('span',{className:'lbl',textContent:'Color code'}),code,el('div',{style:'margin-top:10px'},view),row(btn('Cancel',()=>done(null)),btn('Use color',()=>done(hex),'pri')));paintIt()});
function colors(label,get,set){const wrap=el('div',{className:'sws'}),mark=()=>[...wrap.children].forEach(b=>b.classList.toggle('on',b.dataset.c===get()));
  const none=el('button',{className:'sw none',title:'None',textContent:'⊘',onclick:()=>{set('transparent');changed();mark()}});none.dataset.c='transparent';
  const custom=el('button',{className:'sw custom',title:'Custom color',onclick:async()=>{const c=await pickColor(get());if(c){set(c);changed();mark()}}});wrap.append(none,custom);
  COLORS.forEach(c=>{const b=el('button',{className:'sw',onclick:()=>{set(c);changed();mark()}});b.style.background=c;b.dataset.c=c;wrap.append(b)});mark();return el('div',{},el('span',{className:'lbl',textContent:label}),wrap)}
function copyText(text){if(N&&N.copy)N.copy(text);else if(navigator.clipboard)navigator.clipboard.writeText(text).catch(()=>{});toast('Text copied')}

/* rich text: tap words to style only those words, otherwise everything changes */
let picked=new Set();
const words=m=>{const out=[],re=/\S+/g;let x;while((x=re.exec(m.text)))out.push([x.index,x.index+x[0].length,x[0]]);return out};
function setStyle(m,k,v){const list=words(m).filter(w=>picked.has(w[0]));
  if(k!=='align'&&list.length){for(const [a,b] of list)for(let i=a;i<b;i++)m.st[i]=Object.assign({},m.st[i],{[k]:v});for(let i=0;i<m.st.length;i++)if(!m.st[i])m.st[i]=null}
  else{m[k]=v;if(k!=='align')m.st=(m.st||[]).map(s=>{if(!s)return null;const n=Object.assign({},s);delete n[k];return Object.keys(n).length?n:null})}}
function getStyle(m,k){const w=words(m).find(w=>picked.has(w[0])),s=w&&m.st[w[0]];return s&&s[k]!==undefined?s[k]:m[k]}
function wordChips(m){const box=el('div',{className:'words'});words(m).forEach(w=>{const b=btn(w[2],()=>{picked.has(w[0])?picked.delete(w[0]):picked.add(w[0]);b.classList.toggle('on')},picked.has(w[0])?'on':'');box.append(b)});
  return el('div',{},el('span',{className:'lbl',textContent:'Tap words to style only them (none = whole box)'}),box)}
function editText(m,label){return out=>{const ta=el('textarea',{rows:5,value:m.text});ta.oninput=()=>{const a=m.text,b=ta.value;let s=0;while(s<a.length&&s<b.length&&a[s]===b[s])s++;let e=0;while(e<a.length-s&&e<b.length-s&&a[a.length-1-e]===b[b.length-1-e])e++;
      const st=Array.from({length:a.length},(_,i)=>(m.st||[])[i]||null);st.splice(s,a.length-s-e,...Array(b.length-s-e).fill(st[s-1]||null));m.st=st;m.text=b;picked.clear();changed()};
    out.append(el('span',{className:'lbl',textContent:label||'Text (a new line waits, then writes)'}),ta,row(btn('Copy text',()=>copyText(m.text))))}}
function styleSheet(m){return out=>{out.append(wordChips(m));const bar=el('div',{className:'seg'});
  [['bold','B'],['italic','I'],['underline','U']].forEach(([k,text])=>bar.append(btn(text,()=>{setStyle(m,k,!getStyle(m,k));changed(true)},'k-'+k+(getStyle(m,k)?' on':''))));
  [['left','⇤'],['center','↔'],['right','⇥']].forEach(([a,text])=>bar.append(btn(text,()=>{m.align=a;changed(true)},m.align===a?'on':'')));
  out.append(bar,stepper('Text size',()=>getStyle(m,'size'),v=>setStyle(m,'size',v),{min:10,max:200,step:2}),select('Font',Object.keys(FONTS),()=>getStyle(m,'font'),v=>setStyle(m,'font',v)))}}
function colorSheet(m,boxes){return out=>{out.append(wordChips(m),colors('Text color',()=>getStyle(m,'color'),v=>setStyle(m,'color',v)));(boxes||[]).forEach(([label,obj,key])=>out.append(colors(label,()=>obj[key],v=>obj[key]=v)))}}
const startOptions=[['prev','After the one before'],['page','When the page starts']];
function timeSheet(m,p,isText){return out=>out.append(select('Starts',startOptions,()=>m.from,v=>m.from=v),stepper(m===p.sol?'Seconds after the question':'Delay (seconds)',()=>m.delay||0,v=>m.delay=v,{step:.5,max:600}),stepper('Duration (0 = to page end)',()=>m.dur,v=>m.dur=v,{step:.5,max:600}),
  select('Entrance',ANIMS,()=>m.anim,v=>m.anim=v),...(isText?[stepper('Pause at each new line (s)',()=>p.gap,v=>p.gap=v,{step:.5,max:20})]:[]),...('hand' in m?[check('Write by hand',()=>m.hand,v=>m.hand=v)]:[]))}

/* crop with a box you can drag on the picture */
async function cropper(m){stop();let src,sw,sh;if(m.type==='video'){src=vid(m.blob);await src.ready;sw=src.videoWidth;sh=src.videoHeight}else{img(m.blob);await imgs.get(m.blob).ready;src=imgs.get(m.blob);sw=src.width;sh=src.height}
  await modal((box,done)=>{const k=Math.min(Math.min(innerWidth-84,300)/sw,innerHeight*.5/sh),w=Math.round(sw*k),h=Math.round(sh*k),pad=14,cv=el('canvas',{width:w+pad*2,height:h+pad*2,style:'touch-action:none;display:block;margin:auto;max-width:100%'}),g=cv.getContext('2d');
    let shape=m.shape,r={x:w*m.cl/100,y:h*m.ct/100,w:w*(1-(m.cl+m.cr)/100),h:h*(1-(m.ct+m.cb)/100)},d=null;
    const square=()=>shape==='circle'||shape==='square',fitSquare=()=>{if(square()){const s=Math.min(r.w,r.h);r={x:r.x+(r.w-s)/2,y:r.y+(r.h-s)/2,w:s,h:s}}};
    const paintIt=()=>{g.clearRect(0,0,cv.width,cv.height);g.drawImage(src,pad,pad,w,h);g.save();g.beginPath();g.rect(pad,pad,w,h);const x=pad+r.x,y=pad+r.y;
      if(shape==='circle'){g.moveTo(x+r.w,y+r.h/2);g.arc(x+r.w/2,y+r.h/2,r.w/2,0,7,false)}else g.rect(x,y,r.w,r.h);g.fillStyle='#000a';g.fill('evenodd');g.restore();g.strokeStyle='#fff';g.lineWidth=2;g.strokeRect(x,y,r.w,r.h);
      g.fillStyle='#ff4f8b';[[x,y],[x+r.w,y],[x,y+r.h],[x+r.w,y+r.h]].forEach(([a,b])=>{g.beginPath();g.arc(a,b,9,0,7);g.fill()})};
    const at=e=>{const b=cv.getBoundingClientRect(),f=cv.width/b.width;return [(e.clientX-b.left)*f-pad,(e.clientY-b.top)*f-pad]};
    cv.onpointerdown=e=>{const [x,y]=at(e),c=[[r.x,r.y,0,0],[r.x+r.w,r.y,1,0],[r.x,r.y+r.h,0,1],[r.x+r.w,r.y+r.h,1,1]].find(([a,b])=>Math.hypot(x-a,y-b)<30);d={x,y,o:Object.assign({},r),c};cv.setPointerCapture(e.pointerId)};
    cv.onpointermove=e=>{if(!d)return;const [x,y]=at(e),o=d.o;
      if(d.c){const [,,rx,ry]=d.c,ax=rx?o.x:o.x+o.w,ay=ry?o.y:o.y+o.h;let nw=clamp(rx?x-ax:ax-x,24,rx?w-ax:ax),nh=clamp(ry?y-ay:ay-y,24,ry?h-ay:ay);if(square())nw=nh=Math.min(nw,nh);r={x:rx?ax:ax-nw,y:ry?ay:ay-nh,w:nw,h:nh}}
      else{r.x=clamp(o.x+x-d.x,0,w-o.w);r.y=clamp(o.y+y-d.y,0,h-o.h)}paintIt()};
    cv.onpointerup=cv.onpointercancel=()=>d=null;
    const shapes=el('div',{className:'seg'});[['none','Free'],['square','Square'],['circle','Circle'],['round','Rounded']].forEach(([key,name])=>{const b=btn(name,()=>{shape=key;fitSquare();[...shapes.children].forEach(x=>x.classList.toggle('on',x===b));paintIt()},shape===key?'on':'');shapes.append(b)});
    box.append(cv,shapes,row(btn('Reset',()=>{r={x:0,y:0,w,h};fitSquare();paintIt()}),btn('Cancel',()=>done()),btn('OK',()=>{const pc=v=>Math.round(Math.max(0,v)*1000)/10;Object.assign(m,{shape,cl:pc(r.x/w),ct:pc(r.y/h),cr:pc(1-(r.x+r.w)/w),cb:pc(1-(r.y+r.h)/h)});done();changed(true)},'pri')));fitSquare();paintIt()})}

/* ---------- adding things (always on the page you are looking at) ---------- */
function show_(p,m){p.items.push(m);pi=V.pages.indexOf(p);sel={key:m.id,item:m};selClip=null;scrub=false;t=pageStart(pi);changed(true);pageChips()}
function addText(){stop();syncPage();const p=V.pages[pi],n=p.items.filter(x=>x.type==='text').length;show_(p,textItem({n:nextN(p),color:'#111111',y:clamp(.72+(n%4)*.06,0,.95)}));tab='text';openSheet('Text',editText(sel.item));refresh()}
async function shrink(file){const i=new Image();i.src=url(file);await i.decode();const k=Math.min(1,1600/Math.max(i.width,i.height));if(k===1)return file;
  const c=el('canvas',{width:Math.round(i.width*k),height:Math.round(i.height*k)});c.getContext('2d').drawImage(i,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,file.type==='image/png'?'image/png':'image/jpeg',.9))}
async function addMedia(file,type,more){stop();syncPage();const p=V.pages[pi];toast('Adding…');try{let blob=file,extra={};
    if(type==='image'){blob=await shrink(file);img(blob);await imgs.get(blob).ready}else{blob=file.slice(0,file.size,file.type||'video/mp4');const v=vid(blob);await v.ready;if(!v.videoWidth)throw 0;const d=Math.round(videoLen(v,more||{})*10)/10;extra={dur:d,len:d,w:.8,y:.55}}
    tab='media';show_(p,mediaItem(type,blob,Object.assign(extra,{top:true},more,{n:nextN(p)})));refresh()}catch(e){tell(type==='video'?'This video cannot be read. Try an MP4 video.':'This picture cannot be read.')}}
function pickFile(accept,fn){const f=el('input',{type:'file',accept});f.onchange=()=>{if(f.files[0])fn(f.files[0])};pickFile.last=f;f.click()}
/* front camera inside the app */
async function camera(){stop();syncPage();let stream;try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:true})}catch(e){return tell('Camera not available. Allow camera and microphone for MyReels in phone settings.')}
  let mr=null,timer=null,keep=false;
  await modal((box,done)=>{const view=el('video',{autoplay:true,muted:true,playsInline:true,style:'width:100%;max-height:52vh;border-radius:14px;transform:scaleX(-1);background:#000'});view.srcObject=stream;view.play().catch(()=>{});
    const info=el('p',{textContent:'Front camera'}),go=btn('● Record',()=>{
      if(mr)return mr.stop();const type=['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x)),chunks=[],began=Date.now();
      mr=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2500000});mr.ondataavailable=e=>e.data.size&&chunks.push(e.data);
      mr.onstop=()=>{clearInterval(timer);const len=(Date.now()-began)/1000;done();if(keep!==null&&chunks.length)addMedia(new Blob(chunks,{type:type.split(';')[0]}),'video',{cam:true,len,shape:'circle',w:.36,x:.76,y:.8,top:true,flip:true})};
      mr.start(1000);go.textContent='■ Stop';timer=setInterval(()=>info.textContent='Recording '+Math.round((Date.now()-began)/1000)+' s',500)},'pri');
    box.append(info,view,row(btn('Cancel',()=>{keep=null;if(mr&&mr.state!=='inactive')mr.stop();else done()}),go));camera.cancel=()=>{keep=null;if(mr&&mr.state!=='inactive')mr.stop()}});
  if(mr&&mr.state!=='inactive'){keep=null;mr.stop()}clearInterval(timer);stream.getTracks().forEach(x=>x.stop())}

/* ---------- bottom toolbar and pop-up sheet ---------- */
let sheet=null;
function openSheet(title,build){picked.clear();sheet={title,build};renderSheet()}
function closeSheet(){if(!sheet)return false;sheet=null;if(document.activeElement)document.activeElement.blur();document.body.classList.remove('typing');renderSheet();if(V){timeline();draw()}return true}
function renderSheet(){const box=$('#sheet'),top=box.dataset.t===(sheet&&sheet.title)?$('#sheetBody').scrollTop:0;$('#edit').classList.toggle('open',!!sheet);if(!sheet){box.dataset.t='';return}
  box.dataset.t=sheet.title;$('#sheetTitle').textContent=sheet.title;const body=$('#sheetBody');body.innerHTML='';sheet.build(body);body.scrollTop=top}
$('#sheetClose').onclick=closeSheet;
function removeSel(){const p=V.pages[pi];if(sel.item)p.items=p.items.filter(x=>x!==sel.item);else if(sel.key==='mcq')p.mcq=false;else if(sel.key==='timer')p.timer.on=false;else p.sol.text='';sel=null;closeSheet();changed(true)}
function duplicate(){const p=V.pages[pi],m=sel.item,d=Object.assign({},m,{id:uid(),n:nextN(p),x:clamp(m.x+.04,0,1),y:clamp(m.y+.05,0,1)});if(m.st)d.st=m.st.map(s=>s&&Object.assign({},s));show_(p,d)}
function newQuizPage(){const o=V.pages[pi],p=newPage();Object.assign(p,{bg:Object.assign({},o.bg),gap:o.gap,opts:['','','','']});Object.assign(p.mc,clone(o.mc),{y:o.mc.y});Object.assign(p.mc.q,{text:'New question',st:[]});Object.assign(p.sol,clone(o.sol),{text:'',st:[]});Object.assign(p.timer,o.timer);V.pages.splice(pi+1,0,p);save();tab='mcq';goPage(pi+1);openSheet('Question & options',quizSheet(p))}
const quizSheet=p=>out=>{const ta=el('textarea',{rows:2,value:p.mc.q.text});ta.oninput=()=>{p.mc.q.text=ta.value;p.mc.q.st=[];changed()};const ans=el('div',{className:'seg'});
  'ABCD'.split('').forEach((l,i)=>ans.append(btn(l,()=>{p.correct=i;changed(true)},+p.correct===i?'on':'')));
  out.append(el('span',{className:'lbl',textContent:'Question'}),ta,...[0,1,2,3].map(i=>input('Option '+'ABCD'[i],()=>p.opts[i],v=>p.opts[i]=v)),el('span',{className:'lbl',textContent:'Correct answer'}),ans)};
function pickSheet(title,list){openSheet(title,out=>list.forEach(([name,fn,on])=>out.append(row(btn(name,()=>{fn();changed(true)},'grow'+(on?' on':''))))))}
const PENS=[['pencil','✏️ Pencil'],['ball','🖊 Ball pen'],['marker','🖍 Marker'],['quill','🪶 Feather pen'],['none','No pen']];
const thumbs=[],marginThumbs=[];PATTERNS.slice(0,6).forEach(pattern=>PAPERS.forEach(([paper,line])=>thumbs.push({paper,line,pattern})));
MARGIN.forEach(pattern=>[PAPERS[0],PAPERS[1],PAPERS[5]].forEach(([paper,line])=>marginThumbs.push({paper,line,pattern})));
const bgGrid=(p,list)=>out=>{const b=p.bg,grid=el('div',{className:'bgs'});list.forEach(th=>{const c=el('canvas',{width:60,height:90,className:!b.img&&b.paper===th.paper&&b.pattern===th.pattern&&b.line===th.line?'on':''});drawPattern(c.getContext('2d'),th,60,90,13);c.onclick=()=>{Object.assign(b,th,{img:null});changed(true)};grid.append(c)});out.append(grid)};

/* each tool is [icon, name, action, class] */
function tools(){const p=V.pages[pi],S=(title,build)=>()=>openSheet(title,build),del=['🗑','Delete',removeSel,'danger'],add=(name,fn)=>['＋',name,fn,'add'];
  if(sel&&sel.item&&sel.item.type==='text'){const m=sel.item;return [['✎','Edit',S('Text',editText(m))],['Aa','Style',S('Style',styleSheet(m))],['🎨','Color',S('Color',colorSheet(m,[['Box color',m,'fill']]))],['⏱','Time',S('Time',timeSheet(m,p,true))],add('New text',addText),del,
    ['⧉','Duplicate',duplicate],['📋','Copy',()=>copyText(m.text)],['⤢','Box',S('Box',out=>out.append(stepper('Width (%)',()=>Math.round(m.w*100),v=>m.w=v/100,{min:12,max:100,step:5}),stepper('Rotate (°)',()=>m.rot,v=>m.rot=v,{min:-180,max:180,step:5})))]]}
  if(sel&&sel.item){const m=sel.item;return [['✂','Crop',()=>cropper(m)],['⤢','Size',S('Size & place',out=>{const places=el('div',{className:'seg'});[['↖',.22,.16],['↗',.78,.16],['●',.5,.5],['↙',.22,.84],['↘',.78,.84]].forEach(([n,x,y])=>places.append(btn(n,()=>{m.x=x;m.y=y;changed()})));
        out.append(stepper('Size (%)',()=>Math.round(m.w*100),v=>m.w=v/100,{min:6,max:160,step:4}),stepper('Rotate (°)',()=>m.rot,v=>m.rot=v,{min:-180,max:180,step:5}),el('span',{className:'lbl',textContent:'Place'}),places,check('Mirror',()=>m.flip,v=>m.flip=v),check('Show above the writing',()=>m.top,v=>m.top=v))})],
    ['⏱','Time',S('Time',timeSheet(m,p))],...(m.type==='video'?[['🔊','Sound',S('Video sound',out=>out.append(stepper('Volume (%), 0 = mute',()=>m.vol,v=>m.vol=v,{max:200,step:10})))]]:[]),add(m.type==='video'?'New video':'New photo',()=>pickFile(m.type==='video'?'video/*':'image/*',f=>addMedia(f,m.type))),del,['⧉','Duplicate',duplicate]]}
  if(sel&&sel.key==='timer'){const tm=p.timer;return [['⏱','Time',S('Countdown',out=>out.append(stepper('Seconds',()=>tm.sec,v=>tm.sec=v,{min:1,max:600}),stepper('Start after options (s)',()=>tm.delay||0,v=>tm.delay=v,{step:.5,max:600}),check('Tick sound',()=>tm.tick,v=>tm.tick=v)))],
    ['⤢','Size',S('Timer size',out=>out.append(stepper('Size',()=>tm.size,v=>tm.size=v,{min:6,max:45})))],['🎨','Color',S('Timer color',out=>out.append(colors('Color',()=>tm.color,v=>tm.color=v)))],add('New quiz',newQuizPage),del]}
  if(tab==='solve'){const s=p.sol;return [['✎','Edit',S('Solution',editText(s,'Solution (each new line waits, then writes)'))],['Aa','Style',S('Style',styleSheet(s))],['🎨','Color',S('Color',colorSheet(s,[['Box color',s,'fill']]))],['⏱','Time',S('Time',timeSheet(s,p,true))],
    add('New page',newQuizPage),['🗑','Delete',()=>{s.text='';sel=null;changed(true)},'danger'],['↺','Auto place',()=>{Object.assign(s,{x:.5,y:null,w:88});changed(true)}]]}
  if(tab==='mcq'){const c=p.mc,tm=p.timer;if(!p.mcq)return [add('Add quiz',()=>{p.mcq=true;sel={key:'mcq'};changed(true);openSheet('Question & options',quizSheet(p))}),['⏲','Timer',()=>{tm.on=!tm.on;changed(true)},tm.on?'on':'']];
    return [['✎','Edit',S('Question & options',quizSheet(p))],['Aa','Question style',S('Question style',styleSheet(c.q))],['Aa','Option style',S('Option style',styleSheet(c.opt))],['🎨','Colors',S('Colors',colorSheet(c.q,[['Question box',c,'qfill'],['Option box',c,'fill'],['Correct answer',c,'ok']]))],['🅰','Option text',S('Option text color',out=>out.append(colors('Option text',()=>c.opt.color,v=>c.opt.color=v)))],
      ['⏱','Time',S('Time',timeSheet(c,p))],['⏲','Timer',()=>{if(!tm.on)tm.on=true;sel={key:'timer'};refresh()}],add('New quiz',newQuizPage),['🗑','Delete',()=>{p.mcq=false;sel=null;changed(true)},'danger'],['⤢','Box',S('Box size',out=>out.append(stepper('Width (%)',()=>c.w,v=>c.w=v,{min:35,max:100,step:5}),stepper('Option height (%)',()=>c.h,v=>c.h=v,{min:60,max:300,step:10})))],
      ['📋','Copy',()=>copyText(c.q.text+'\n'+p.opts.map((o,i)=>'ABCD'[i]+') '+o).join('\n'))]]}
  if(tab==='text')return [add('Add text',addText),...p.items.filter(x=>x.type==='text').map((x,i)=>['🅣',x.text.trim().slice(0,10)||'Text '+(i+1),()=>{sel={key:x.id,item:x};scrub=false;t=pageStart(pi);refresh()}])];
  if(tab==='media')return [['🖼','Photo',()=>pickFile('image/*',f=>addMedia(f,'image')),'add'],['🎬','Video',()=>pickFile('video/*',f=>addMedia(f,'video')),'add'],['📷','Camera',camera,'add'],...p.items.filter(x=>x.type!=='text').map((x,i)=>[x.type==='video'?'▶':'▣',(x.cam?'Camera ':x.type==='video'?'Video ':'Photo ')+(i+1),()=>{sel={key:x.id,item:x};scrub=false;t=pageStart(pi);refresh()}])];
  if(tab==='voice'){const c=selClip&&V.clips.includes(selClip)?selClip:null;return [[recorder?'■':'🎙',recorder?'Stop':'Record',record_,'add'],['♪','Music',()=>pickFile('audio/*',f=>addClip(f.slice(0,f.size,f.type),f.name.slice(0,18),0,{music:true,vol:.4})),'add'],['＋','Audio here',()=>pickFile('audio/*',f=>addClip(f.slice(0,f.size,f.type),f.name.slice(0,18),t>=total()-.05?0:t))],['✂','Cut',cut],
    ...(c?[['⏩','Speed',S('Speed',out=>out.append(stepper('Speed (1 = normal)',()=>c.speed,v=>c.speed=v,{min:.5,max:2,step:.1})))],['🔊','Volume',S('Volume',out=>out.append(stepper('Volume (%)',()=>Math.round(c.vol*100),v=>c.vol=v/100,{max:200,step:10}),check('Background music (does not lengthen video)',()=>c.music,v=>c.music=v)))],
      ['⇤','To line',()=>{c.start=t;settle(c);changed(true)}],['⧉','Copy',()=>{const d=Object.assign({},c,{id:uid(),start:c.start+clipLen(c)});d.lane=freeLane(d);V.clips.push(d);selClip=d;changed(true)}],['🗑','Delete',()=>{V.clips=V.clips.filter(x=>x!==c);selClip=null;closeSheet();changed(true)},'danger']]:[])]}
  if(tab==='bg'){const b=p.bg;return [['▦','Ready',S('36 backgrounds',bgGrid(p,thumbs))],['▤','Margin',S('Margin pages',bgGrid(p,marginThumbs))],
    ['🎨','Colors',S('Background colors',out=>out.append(colors('Paper color',()=>b.paper,v=>{b.paper=v;b.img=null}),colors('Line color',()=>b.line,v=>b.line=v),select('Pattern',PATTERNS.concat(MARGIN),()=>b.pattern,v=>b.pattern=v),stepper('Pattern size',()=>b.cell,v=>b.cell=v,{min:15,max:150,step:5})))],
    ['🖼','Picture',()=>pickFile('image/*',async f=>{try{b.img=await shrink(f);img(b.img);changed(true)}catch(e){tell('This picture cannot be read.')}}),'add'],
    ...(b.img?[['⤢','Picture size',S('Picture',out=>out.append(stepper('Size (%)',()=>b.zoom,v=>b.zoom=v,{min:30,max:400,step:10}),stepper('Make lighter (%)',()=>b.fade,v=>b.fade=v,{max:90,step:5})))],['🗑','Remove',()=>{b.img=null;changed(true)},'danger']]:[]),
    ['⧈','All pages',()=>{V.pages.forEach(x=>x.bg=Object.assign({},b));changed();toast('Used on all pages')}]]}
  return [['▭','Shape',()=>pickSheet('Video shape',[['9:16','Tall (Reels)'],['16:9','Wide'],['1:1','Square']].map(([k,n])=>[n,()=>V.ratio=k,V.ratio===k]))],['✏️','Pen',()=>pickSheet('Writing pen',PENS.map(([k,n])=>[n,()=>V.pen=k,V.pen===k]))],
    ['⇄','Effect',()=>pickSheet('Page change effect',[['none','None'],['fade','Fade'],['slide','Slide'],['zoom','Zoom']].map(([k,n])=>[n,()=>V.transition=k,V.transition===k]))],
    ['⏳','Extra time',S('Extra time (seconds)',out=>out.append(stepper('At video start',()=>V.lead,v=>V.lead=v,{max:600}),stepper('At video end',()=>V.tail,v=>V.tail=v,{max:600}),stepper('After this page',()=>p.extra,v=>p.extra=v,{max:600})))],
    ['HD','Quality',()=>pickSheet('Export quality',[[1,'HD 720p (faster)'],[1.5,'Full HD 1080p']].map(([k,n])=>[n,()=>quality=k,quality===k]))],['📸','Save picture',savePicture]]}
function panel(){const box=$('#tools'),key=tab+'|'+(sel?sel.key:'')+'|'+(selClip?selClip.id:''),left=box.dataset.k===key?box.scrollLeft:0;box.innerHTML='';box.dataset.k=key;
  for(const [icon,name,fn,cls] of tools())box.append(el('button',{className:cls||'',onclick:()=>{stop();fn()}},el('b',{textContent:icon}),name));box.scrollLeft=left;renderSheet()}
TABS.forEach(([k,icon,name])=>{const b=el('button',{onclick:()=>{tab=k;sel=null;selClip=null;sheet=null;refresh()}},el('b',{textContent:icon}),name);b.dataset.tab=k;$('#tabs').append(b)});
function pageChips(){const box=$('#pages');box.innerHTML='';V.pages.forEach((p,i)=>box.append(btn(String(i+1),()=>goPage(i),i===pi?'on':'')))}
function refresh(){pageChips();[...$('#tabs').children].forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));draw();panel();timeline();draw()}
function goPage(i){stop();touched=0;resume=false;clearTimeout(resumeT);pi=i;sel=null;sheet=null;scrub=false;t=pageStart(i);refresh()}
$('#addPg').onclick=()=>{stop();newQuizPage()};
$('#pgMenu').onclick=()=>modal((box,done)=>{const act=fn=>()=>{done();fn()},move=d=>{const j=pi+d;if(j<0||j>=V.pages.length)return;const a=V.pages[pi];V.pages[pi]=V.pages[j];V.pages[j]=a;save();goPage(j)};
  box.append(el('p',{textContent:'Page '+(pi+1)}),row(btn('Duplicate page',act(()=>{const d=clone(V.pages[pi]);d.id=uid();d.items.forEach(m=>m.id=uid());V.pages.splice(pi+1,0,d);save();goPage(pi+1)}),'grow')),row(btn('◀ Move earlier',act(()=>move(-1)),'grow'),btn('Move later ▶',act(()=>move(1)),'grow')),
    row(btn('Delete page',act(async()=>{if(V.pages.length<2)return toast('A video needs one page');if(await sure('Delete page '+(pi+1)+'?')){V.pages.splice(pi,1);save();goPage(Math.max(0,pi-1))}}),'red grow')),row(btn('Close',()=>done())))});
$('#undo').onclick=()=>travel(-1);$('#redo').onclick=()=>travel(1);
document.addEventListener('focusin',e=>{if(e.target.matches('textarea,input[type=text],input[type=number]')&&$('#modal').classList.contains('hide'))document.body.classList.add('typing')});
document.addEventListener('focusout',()=>setTimeout(()=>{if(!active())document.body.classList.remove('typing')},150));
window.addEventListener('resize',()=>{if(V&&!exporting)timeline()});

/* ---------- save video and picture ---------- */
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return btoa(s)};
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const safe=n=>n.replace(/[\\/:*?"<>|]/g,' ').trim()||'video';
async function saveFile(blob,name){if(!N){const a=el('a',{href:url(blob),download:name});document.body.append(a);a.click();a.remove();return}
  if(!N.begin(name,blob.type||'application/octet-stream'))return tell('Could not save. Allow storage access and try again.');
  for(let i=0;i<blob.size;i+=393216)if(!N.chunk((await toData(blob.slice(i,i+393216))).split(',')[1])){N.end(false);return tell('Saving failed. Check free space.')}
  tell(N.end(true)?'Saved: '+name:'Saving failed.')}
function savePicture(){stop();closeSheet();const i=pageAt(t)[0];exporting=true;setSize();hits=[];paint(i,timing(V.pages[i]).dur,true);
  stage.toBlob(b=>{exporting=false;draw();saveFile(b,safe(V.name)+' page '+(i+1)+'.png')},'image/png')}
async function mixSound(dur){const rate=44100,oc=new OfflineAudioContext(1,Math.ceil(dur*rate),rate);schedule(oc,await sounds(),tickTimes(),0,0);
  const f=(await oc.startRendering()).getChannelData(0),out=new Int16Array(f.length);for(let i=0;i<f.length;i++)out[i]=Math.max(-1,Math.min(1,f[i]))*32767;return new Uint8Array(out.buffer)}
/* a picture that cannot have changed since the last frame is not drawn again */
function stillKey(i,lt){const p=V.pages[i],T=timing(p),near=(a,b)=>lt>=a-.05&&lt<b+.05;
  if(i>0&&lt<.65)return null;if(p.timer.on&&near(T.ts,T.reveal))return null;if(T.at.mcq&&near(T.at.mcq.start,T.optEnd+.6))return null;
  let key=i+'|'+(lt>=T.reveal);for(const [k,a] of Object.entries(T.at)){if(typeof a!=='object')continue;const m=p.items.find(x=>x.id===k),on=lt>=a.start&&lt<a.stop;if(on&&m&&m.type==='video')return null;if(k!=='mcq'&&near(a.start,a.finish+.6))return null;key+=on?'1':'0'}
  return key}
let cancelled=false;
async function exportVideo(){if(exporting)return;if(!N)return tell('Video export works in the installed MyReels app.');
  stop();closeSheet();record();const fps=24,keepT=t,keepSel=sel;sel=null;scrub=false;exporting=true;cancelled=false;
  const status=el('p',{textContent:'Preparing…'});modal(box=>box.append(status,el('div',{className:'row'},btn('Cancel',()=>cancelled=true,'red'))));const lock=modal.cancel;modal.cancel=()=>cancelled=true;
  const check=ok=>{if(!ok)throw new Error(N.lastError())};let done=false,message='';
  try{const all=V.pages.reduce((a,p)=>a.concat(p.items),[]);for(const m of all){if(m.type==='video')await vid(m.blob).ready;if(m.type==='image'){img(m.blob);await imgs.get(m.blob).ready}}
    await Promise.all([...imgs.values()].map(i=>i.ready));if(document.fonts)await document.fonts.ready;
    const dur=total();t=0;draw();check(N.videoStart(stage.width,stage.height,fps,quality>1?8e6:4e6));
    status.textContent='Preparing sound…';const pcm=await mixSound(dur);for(let i=0;i<pcm.length;i+=262144)check(N.videoSound(b64(pcm.subarray(i,i+262144))));check(N.videoSoundEnd());
    const n=Math.ceil(dur*fps);let last=null,lastKey=null;
    for(let f=0;f<n;f++){if(cancelled)throw new Error('cancelled');t=f/fps;const [i,lt]=pageAt(t),key=stillKey(i,lt);
      if(key!==null&&key===lastKey)check(N.videoFrame(''));else{const p=V.pages[i],T=timing(p);for(const m of p.items)if(m.type==='video'&&onNow(T,m,lt))await seek(vid(m.blob),videoTime(T,m,lt));
        draw();const data=stage.toDataURL('image/jpeg',.9);check(N.videoFrame(data===last?'':data.slice(data.indexOf(',')+1)));last=data}
      lastKey=key;if(f%12===0){status.textContent='Making video… '+Math.round(f*100/n)+'%';await new Promise(r=>setTimeout(r))}}
    status.textContent='Saving…';await new Promise(r=>setTimeout(r,30));check(N.videoFinish(safe(V.name)+'.mp4'));done=true;message=dur.toFixed(1)+'s video saved in your gallery, folder MyReels.';
  }catch(e){N.cancel();message=cancelled?'Cancelled.':'Could not make the video: '+e.message}
  exporting=false;t=keepT;sel=keepSel;draw();lock();
  modal((box,close)=>box.append(el('p',{textContent:(done?'✅ ':'')+message}),el('div',{className:'row'},btn('Close',()=>close()),done?btn('▶ Watch',()=>N.open()):null,done?btn('Share',()=>N.share(),'pri'):null)));window.lastExport=message}
$('#export').onclick=exportVideo;

/* ---------- screens ---------- */
function show(id,title){stop();sheet=null;['home','proj','edit'].forEach(s=>$('#'+s).classList.toggle('hide',s!==id));$('#back').classList.toggle('hide',id==='home');$('#htools').classList.toggle('hide',id!=='edit');$('#htitle').textContent=title}
function listItem(list,icon,label,sub,open,rename,del){list.append(el('div',{className:'card row'},el('button',{className:'grow',style:'text-align:left',onclick:open},icon+'  '+label,el('div',{className:'note',textContent:sub})),btn('✏️',rename),btn('🗑',del,'red')))}
function home(){P=V=null;show('home','MyReels');const l=$('#plist');l.innerHTML=projects.length?'':'<p class="note">Make your first project.</p>';
  projects.forEach(p=>listItem(l,'📁',p.name,p.videos.length+' videos',()=>{P=p;projectView()},async()=>{const n=await ask('Project name',p.name);if(n){p.name=n;put(p);home()}},async()=>{if(await sure('Delete project "'+p.name+'" and all its videos?')){projects=projects.filter(x=>x!==p);remove(p.id);home()}}))}
function logoSize(){$('#wm').innerHTML='';$('#wm').append(stepper('Logo size',()=>P.wm,v=>{P.wm=v},{min:6,max:45}))}
function projectView(){record();if(P)put(P);V=null;show('proj',P.name);logoSize();$('#logost').textContent=P.logo?'✅ Logo added':'No logo';const l=$('#vlist');l.innerHTML='';
  P.videos.forEach(v=>listItem(l,'🎬',v.name,v.pages.length+' pages',()=>openVideo(v),async()=>{const n=await ask('Video name',v.name);if(n){v.name=n;put(P);projectView()}},async()=>{if(await sure('Delete "'+v.name+'"?')){P.videos=P.videos.filter(x=>x!==v);put(P);projectView()}}))}
function openVideo(v){V=v;pi=0;sel=selClip=null;sheet=null;t=0;scrub=false;tab='mcq';hist=[clone(v)];hi=0;histButtons();show('edit',v.name);refresh()}
$('#back').onclick=()=>{if(recorder)return stop();V?projectView():home()};
window.onBack=()=>{if(modal.cancel){if(camera.cancel){camera.cancel();camera.cancel=null}modal.cancel();return true}if(V&&closeSheet())return true;if(active()){document.activeElement.blur();return true}if(!$('#back').classList.contains('hide')){$('#back').click();return true}return false};
$('#newP').onclick=async()=>{const n=await ask('Project name','Project '+(projects.length+1));if(!n)return;P={id:uid(),name:n,logo:null,wm:18,videos:[]};projects.push(P);put(P);projectView()};
$('#newV').onclick=async()=>{const n=await ask('Video name','Video '+(P.videos.length+1));if(!n)return;const v=newVideo(n);P.videos.push(v);put(P);openVideo(v)};
$('#logo').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{P.logo=await shrink(f);put(P);projectView()}catch(x){tell('This picture cannot be read.')}};
$('#nologo').onclick=()=>{P.logo=null;put(P);projectView()};

/* ---------- project copy ---------- */
$('#backup').onclick=async()=>{toast('Preparing copy…');const map=new Map();walk(P,b=>{map.set(b,null);return b});for(const b of map.keys())map.set(b,await toData(b));
  saveFile(new Blob([JSON.stringify(P,(k,v)=>v instanceof Blob?{__blob:map.get(v)}:v)],{type:'application/json'}),safe(P.name)+' project copy.json')};
function fromData(u){const i=u.indexOf(','),s=atob(u.slice(i+1)),a=new Uint8Array(s.length);for(let k=0;k<s.length;k++)a[k]=s.charCodeAt(k);return new Blob([a],{type:u.slice(5,i).split(';base64')[0]})}
$('#imp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const p=JSON.parse(await new Response(f).text(),(k,v)=>v&&v.__blob?fromData(v.__blob):v);if(!Array.isArray(p.videos))throw 0;p.id=uid();fix(p);projects.push(p);put(p);home()}catch(x){tell('This is not a project copy file.')}};

(async()=>{db=await openDB();try{projects=(await loadAll()).map(fix)}catch(e){}if(!db)noSave();if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
  if(document.fonts)document.fonts.forEach(f=>f.load().catch(()=>{}));home()})();
