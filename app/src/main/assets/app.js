'use strict';
const $=s=>document.querySelector(s),N=window.Android;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const el=(tag,props,...kids)=>{const e=Object.assign(document.createElement(tag),props||{});for(const k of kids)if(k!=null)e.append(k);return e};
const btn=(text,fn,cls)=>el('button',{textContent:text,className:cls||'',onclick:fn});
const COLORS=['#111111','#ffffff','#6d28d9','#1d4ed8','#0284c7','#06b6d4','#0f766e','#15803d','#65a30d','#fde047','#ca8a04','#ea580c','#dc2626','#be185d','#ec4899','#a855f7','#7c2d12','#475569','#94a3b8','#67e8f9'];
const FONTS={'Default':'system-ui','Arial':'Arial_','Times New Roman':'Times_','Calibri':'Calibri_','Courier':'Courier_','Comic Sans':'Comic_','Poppins':'Poppins_','Montserrat':'Montserrat_','Lora':'Lora_','Anton (heavy)':'Anton_','Handwriting':'cursive'};
const ANIMS=[['none','None'],['fade','Fade in'],['zoom','Zoom in'],['right','Slide in from right'],['left','Slide in from left']];
const TABS=[['text','🅣','Text'],['solve','✎','Solve'],['mcq','☑','MCQ'],['media','🖼','Media'],['voice','🎙','Voice'],['bg','▦','Back'],['video','⚙','Video']];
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
function vid(blob){let v=vids.get(blob);if(!v){v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
  v.ready=new Promise(r=>{v.onloadeddata=()=>{v.currentTime=.01;r()};v.onerror=r;setTimeout(r,8000)});v.onseeked=()=>redraw();v.src=url(blob);vids.set(blob,v)}return v}
let redrawT;function redraw(){if(V&&!playing&&!exporting){cancelAnimationFrame(redrawT);redrawT=requestAnimationFrame(draw)}}
const seek=(v,s)=>new Promise(r=>{if(Math.abs(v.currentTime-s)<.015&&!v.seeking)return r();const done=()=>{v.removeEventListener('seeked',done);r()};v.addEventListener('seeked',done);v.currentTime=s;setTimeout(done,3000)});
let AC;const audio=()=>AC||(AC=new (window.AudioContext||window.webkitAudioContext)());
async function decode(blob){let b=auds.get(blob);if(!b){b=await audio().decodeAudioData(await new Response(blob).arrayBuffer());auds.set(blob,b)}return b}

/* change speed without changing the pitch of the voice (overlap-add) */
const stretched=new Map();
async function voice(c){const b=await decode(c.blob);if((c.speed||1)===1)return {buf:b,off:c.in,len:c.out-c.in};
  const key=idOf(c.blob)+'|'+c.in+'|'+c.out+'|'+c.speed;let out=stretched.get(key);
  if(!out){const r=b.sampleRate,src=b.getChannelData(0).subarray(Math.floor(c.in*r),Math.floor(c.out*r)),size=Math.round(r*.04)&~1,hop=size/2,len=Math.max(size,Math.floor(src.length/c.speed)),y=new Float32Array(len+size);let prev=0;
    for(let o=0,k=0;o<len;o+=hop,k++){let at=Math.round(k*hop*c.speed);if(k){const want=prev+hop;let best=-1e18,pick=at;for(let d=-hop/2;d<=hop/2;d+=6){const s=at+d;if(s<0||s+hop>src.length)continue;let sum=0;for(let j=0;j<hop;j+=6)sum+=src[s+j]*(src[want+j]||0);if(sum>best){best=sum;pick=s}}at=pick}
      for(let j=0;j<size;j++){const w=k||j>=hop?.5-.5*Math.cos(2*Math.PI*j/size):1;y[o+j]+=(src[at+j]||0)*w}prev=at}
    out=audio().createBuffer(1,len,r);out.getChannelData(0).set(y.subarray(0,len));stretched.set(key,out)}
  return {buf:out,off:0,len:out.duration}}

/* ---------- model ---------- */
const bgDefault=()=>({paper:'#ffffff',line:'#c3d0f5',pattern:'grid',cell:45,img:null,zoom:100,fade:30});
const mcDefault=()=>({x:.5,y:null,w:80,h:100,size:34,text:'#111111',fill:'#ffffff',ok:'#16a34a',font:'Default',bold:false,italic:false,align:'left',anim:'fade',delay:null,dur:0});
const timerDefault=()=>({on:true,sec:5,color:'#ea580c',size:14,x:.5,y:.87,tick:true});
const newPage=()=>({id:uid(),title:'Solve: 2x + 5 = 15',lines:'2x + 5 = 15 | First, write the equation\n2x = 15 − 5 | Move five to the right side\n2x = 10 | Fifteen minus five is ten\nx = 5 | Divide by two, so x is five',
  color:'#6d28d9',size:44,font:'Default',bold:false,italic:false,align:'center',textY:.12,pace:1,extra:1,mcq:true,opts:['3','5','7','10'],correct:1,mc:mcDefault(),timer:timerDefault(),
  before:'Look at the question and find the answer',after:'The correct answer is B',bg:bgDefault(),items:[]});
const newVideo=name=>({id:uid(),name,ratio:'9:16',transition:'fade',lead:0,tail:0,pen:true,pages:[newPage()],clips:[]});
const textItem=o=>Object.assign({id:uid(),type:'text',x:.5,y:.7,w:.75,rot:0,delay:0,dur:0,anim:'none',hand:true,text:'Your text',st:[],size:44,color:'#111111',font:'Default',bold:false,italic:false,align:'center'},o);
const mediaItem=(type,blob,o)=>Object.assign({id:uid(),type,blob,x:.5,y:.6,w:.6,rot:0,delay:0,dur:0,anim:'none',shape:'none',cl:0,cr:0,ct:0,cb:0,vol:100},o);
/* bring videos made with the earlier app up to date */
const OLDFONT={Serif:'Times New Roman',Typewriter:'Courier',Handwriting:'Handwriting',Casual:'Comic Sans',Narrow:'Calibri'};
function fix(p){p.videos.forEach(v=>{Object.assign(v,{lead:v.lead||0,tail:v.tail||0,pen:v.pen!==false});(v.clips||(v.clips=[])).forEach(c=>c.speed=c.speed||1);v.pages=v.pages.map(o=>{if(o.items)return o;
  const g=Object.assign(newPage(),{id:o.id,title:o.title,lines:o.lines,color:o.color,size:Math.round((o.size||6)*7.2),font:OLDFONT[o.font]||'Default',bold:!!o.bold,textY:o.textY,pace:o.pace,extra:o.extra,mcq:o.mcq,opts:o.opts,correct:o.correct,before:o.before,after:o.after});
  Object.assign(g.mc,{x:o.mcqX==null?.5:o.mcqX,y:o.mcqY==null?null:o.mcqY,w:Math.round((o.mcqW||.8)*100),h:Math.round((o.mcqH||1)*100)});
  Object.assign(g.timer,{on:o.timerOn,sec:o.timerSec,color:o.timerColor,size:o.timerSize,x:o.timerX,y:o.timerY,tick:o.tick});
  const bg={white:['#ffffff','#c3d0f5','none'],grid:['#ffffff','#c3d0f5','grid'],cream:['#fdf6e3','#d9c49a','none'],black:['#173b2f','#3f6b5a','none'],image:['#ffffff','#c3d0f5','none']}[o.bg]||['#ffffff','#c3d0f5','grid'];
  Object.assign(g.bg,{paper:bg[0],line:bg[1],pattern:bg[2],img:o.bg==='image'?o.bgImg:null,zoom:Math.round((o.bgZoom||1)*100),fade:Math.round((o.bgFade==null?.3:o.bgFade)*100)});
  (o.imgs||[]).forEach(m=>g.items.push(mediaItem('image',m.blob,{x:m.x,y:m.y,w:m.w})));
  (o.texts||[]).forEach(x=>g.items.push(textItem({text:x.s,x:x.x,y:x.y,w:x.w,size:Math.round(x.size*7.2),color:x.color,bold:x.bold,font:OLDFONT[x.font]||'Default'})));return g})});return p}

/* ---------- timing ---------- */
const num=s=>parseFloat(String(s||'').replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)));
const parse=p=>p.lines.split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{const a=s.split('|').map(x=>x.trim()),sec=num(a[2]);return {w:a[0]||'',say:a[1]||'',sec:sec>0?sec:Math.max(1.8,(a[1]||a[0]||'').length*.085*p.pace)}});
const writeTime=s=>clamp(String(s).length*.07,.5,4);
function timing(p){const i=V.pages.indexOf(p),lead=i===0?+V.lead||0:0;let x=lead+.3;const head=p.title?writeTime(p.title)*.7:0;x+=head+.2;
  const lines=parse(p).map(l=>{const o=Object.assign({start:x},l);x+=l.sec;return o});
  const solEnd=x,ask=p.mcq||p.timer.on;let appear=p.mc.delay==null?solEnd:lead+p.mc.delay,ts=appear,reveal=appear,end=solEnd;
  if(ask){if(p.before)ts+=Math.max(1.5,p.before.length*.075*p.pace);else if(p.mcq)ts+=1;reveal=ts+Math.max(1,+p.timer.sec||1);
    end=Math.max(end,reveal+(p.mcq?(p.after?Math.max(2,p.after.length*.085*p.pace):2):.5));if(p.mcq&&p.mc.dur)end=Math.max(end,appear+p.mc.dur)}
  for(const m of p.items)end=Math.max(end,lead+m.delay+(m.dur||(m.type==='text'&&m.hand?writeTime(m.text)+1:1.5)));
  end+=Math.max(0,+p.extra||0)+(i===V.pages.length-1?+V.tail||0:0);return {lead,lines,head,appear,ts,reveal,dur:end}}
const pageStart=i=>V.pages.slice(0,i).reduce((s,p)=>s+timing(p).dur,0);
const clipLen=c=>(c.out-c.in)/(c.speed||1);
const total=()=>Math.max(pageStart(V.pages.length),...V.clips.map(c=>c.start+clipLen(c)));
function pageAt(time){let x=0;for(let i=0;i<V.pages.length;i++){const d=timing(V.pages[i]).dur;if(time<x+d-1e-6||i===V.pages.length-1)return [i,time-x];x+=d}}
const itemSpan=(T,m)=>[T.lead+m.delay,m.dur?T.lead+m.delay+m.dur:1e9];

/* ---------- drawing ---------- */
const font=(px,s)=>`${s.italic?'italic ':''}${s.bold?'700 ':''}${px}px ${FONTS[s.font]||'system-ui'},"Noto Sans Bengali",sans-serif`;
function drawPattern(g,bg,W,H,cell){g.fillStyle=bg.paper;g.fillRect(0,0,W,H);const s=Math.max(4,cell),k=bg.pattern;g.strokeStyle=g.fillStyle=bg.line;g.lineWidth=Math.max(.7,s/30);
  const path=fn=>{g.beginPath();fn();g.stroke()},V_=step=>{for(let x=step;x<W;x+=step){g.moveTo(x,0);g.lineTo(x,H)}},H_=step=>{for(let y=step;y<H;y+=step){g.moveTo(0,y);g.lineTo(W,y)}},D=(step,dir)=>{for(let x=-H;x<W+H;x+=step){g.moveTo(x,0);g.lineTo(x+dir*H,H)}};
  if(k==='grid')path(()=>{V_(s);H_(s)});else if(k==='ruled')path(()=>H_(s));else if(k==='columns')path(()=>V_(s));else if(k==='diagonal')path(()=>D(s,1));else if(k==='diamond')path(()=>{D(s*1.4,1);D(s*1.4,-1)});else if(k==='triangle')path(()=>{H_(s);D(s*1.15,.577);D(s*1.15,-.577)});
  else if(k==='graph'){g.lineWidth=s/60;path(()=>{V_(s/4);H_(s/4)});g.lineWidth=s/22;path(()=>{V_(s);H_(s)})}
  else if(k==='notebook'){path(()=>H_(s));g.strokeStyle='#ef6f6f';path(()=>{g.moveTo(s*1.6,0);g.lineTo(s*1.6,H);g.moveTo(s*1.85,0);g.lineTo(s*1.85,H)})}
  else if(k==='dots')for(let x=s;x<W;x+=s)for(let y=s;y<H;y+=s){g.beginPath();g.arc(x,y,s/14,0,7);g.fill()}
  else if(k==='plus')path(()=>{for(let x=s;x<W;x+=s)for(let y=s;y<H;y+=s){g.moveTo(x-s/8,y);g.lineTo(x+s/8,y);g.moveTo(x,y-s/8);g.lineTo(x,y+s/8)}});
  else if(k==='checker'){g.globalAlpha=.3;for(let x=0;x<W/s;x++)for(let y=0;y<H/s;y++)if((x+y)%2)g.fillRect(x*s,y*s,s,s);g.globalAlpha=1}}
function drawBg(g,p,W,H){const b=p.bg,U=Math.min(W,H);drawPattern(g,b,W,H,b.cell*U/720);const i=img(b.img);if(i){const k=Math.max(W/i.width,H/i.height)*b.zoom/100;g.drawImage(i,(W-i.width*k)/2,(H-i.height*k)/2,i.width*k,i.height*k);g.globalAlpha=b.fade/100;g.fillStyle='#fff';g.fillRect(0,0,W,H);g.globalAlpha=1}}

/* lay out text; a text box can have different styles on parts of its text (st[i] for character i) */
function layout(g,s,maxW,scale){const rows=[];let at=0;
  for(const para of String(s.text).split('\n')){let row={runs:[],w:0,h:0};const flush=()=>{if(!row.h)row.h=s.size*scale*1.35;rows.push(row);row={runs:[],w:0,h:0}};
    for(const word of para.split(/(\s+)/)){if(!word)continue;const parts=[];let j=0;
      while(j<word.length){const st=(s.st&&s.st[at+j])||null,key=JSON.stringify(st);let k=j+1;while(k<word.length&&JSON.stringify((s.st&&s.st[at+k])||null)===key)k++;
        const o=Object.assign({},s,st),px=o.size*scale,f=font(px,o);g.font=f;const text=word.slice(j,k);parts.push({text,f,color:o.color,w:g.measureText(text).width,h:px*1.35});j=k}
      at+=word.length;const w=parts.reduce((n,r)=>n+r.w,0),space=/^\s+$/.test(word);
      if(!space&&row.w+w>maxW&&row.runs.length)flush();if(space&&!row.runs.length&&rows.length)continue;
      parts.forEach(r=>{row.runs.push(r);row.w+=r.w;row.h=Math.max(row.h,r.h)})}
    at++;flush()}
  rows.forEach(r=>{while(r.runs.length&&/^\s+$/.test(r.runs[r.runs.length-1].text))r.w-=r.runs.pop().w});return rows}
const rowsHeight=rows=>rows.reduce((n,r)=>n+r.h,0);
let pens=[];
/* draws rows as if written by hand: prog 0..1 sweeps left to right, with a pen at the tip */
function writeRows(g,rows,left,top,width,align,prog,time){const all=rows.reduce((n,r)=>n+r.w,0);let done=all*clamp(prog,0,1),y=top;g.textAlign='left';g.textBaseline='middle';
  for(const r of rows){const x0=left+(align==='left'?0:align==='right'?width-r.w:(width-r.w)/2),mid=y+r.h/2,part=prog>=1?r.w:Math.min(r.w,done);done-=r.w;y+=r.h;
    if(part<=0&&prog<1)continue;g.save();if(part<r.w){g.beginPath();g.rect(x0-r.h,mid-r.h*.75,r.h+part,r.h*1.5);g.clip();
      const m=g.getTransform?g.getTransform():null;pens.push({x:x0+part,y:mid+Math.sin(time*31)*r.h*.17,size:r.h,m})}
    let x=x0;for(const run of r.runs){g.font=run.f;g.fillStyle=run.color;g.fillText(run.text,x,mid);x+=run.w}g.restore()}}
function drawPen(g,p){g.save();if(p.m)g.setTransform(p.m);g.translate(p.x,p.y);g.rotate(.65);const s=p.size*.95;
  g.fillStyle='#1f2937';g.beginPath();g.moveTo(0,0);g.lineTo(s*.09,-s*.22);g.lineTo(-s*.09,-s*.22);g.fill();
  g.fillStyle='#f59e0b';g.fillRect(-s*.09,-s,s*.18,s*.78);g.fillStyle='#ef4444';g.fillRect(-s*.09,-s*1.12,s*.18,s*.12);g.restore()}
/* entrance animation around a centre point */
function animate(g,anim,since,cx,cy,W){if(anim==='none'||since>=.5)return;const k=clamp(since/.5,0,1),e=1-Math.pow(1-k,3);g.globalAlpha=k;
  if(anim==='zoom'){g.translate(cx,cy);g.scale(.3+.7*e,.3+.7*e);g.translate(-cx,-cy)}else if(anim==='right')g.translate((1-e)*W,0);else if(anim==='left')g.translate(-(1-e)*W,0)}
function roundRect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function crop(m,sw,sh){let x=sw*m.cl/100,y=sh*m.ct/100,w=sw*(1-(m.cl+m.cr)/100),h=sh*(1-(m.ct+m.cb)/100);if(m.shape==='circle'||m.shape==='square'){const s=Math.min(w,h);x+=(w-s)/2;y+=(h-s)/2;w=h=s}return [x,y,w,h]}

/* time = seconds inside the page; all = show everything (editing) */
function drawPage(g,p,time,all){const W=g.canvas.width,H=g.canvas.height,U=Math.min(W,H),S=U/720,T=timing(p),main=g===ctx;pens=[];
  const hit=(key,cx,cy,w,h,rot,item)=>{if(main)hits.push({key,cx,cy,w,h,rot:rot||0,item})};
  const prog=(start,len)=>all?1:(time-start)/len;
  drawBg(g,p,W,H);
  for(const m of p.items.filter(m=>m.type!=='text')){const [a,b]=itemSpan(T,m);if(!all&&(time<a||time>=b))continue;
    let src,sw,sh;if(m.type==='video'){src=vid(m.blob);sw=src.videoWidth;sh=src.videoHeight;if(!sw)continue}else{src=img(m.blob);if(!src)continue;sw=src.width;sh=src.height}
    const [sx,sy,cw,ch]=crop(m,sw,sh),dw=m.w*W,dh=dw*ch/cw,cx=m.x*W,cy=m.y*H;g.save();if(!all)animate(g,m.anim,time-a,cx,cy,W);g.translate(cx,cy);g.rotate(m.rot*Math.PI/180);
    if(m.shape==='circle'){g.beginPath();g.arc(0,0,Math.min(dw,dh)/2,0,7);g.clip()}else if(m.shape==='round'){roundRect(g,-dw/2,-dh/2,dw,dh,Math.min(dw,dh)*.14);g.clip()}
    g.drawImage(src,sx,sy,cw,ch,-dw/2,-dh/2,dw,dh);g.restore();hit(m.id,cx,cy,dw,dh,m.rot,m)}
  /* question and solution */
  const width=W*.88,left=W*.06,base={size:p.size,color:p.color,font:p.font,bold:p.bold,italic:p.italic,align:p.align};
  const build=k=>[p.title?layout(g,Object.assign({},base,{text:p.title,bold:true}),width,S*k):[],T.lines.map(l=>layout(g,Object.assign({},base,{text:l.w}),width,S*k))];
  const top=H*p.textY,auto=p.mc.y==null,room=H*.97-top-(p.mcq&&auto?(W>H?2:4)*p.mc.size*S*1.95*p.mc.h/100:0);let k=1,head,body,height;
  for(let n=0;n<14;n++){[head,body]=build(k);height=rowsHeight(head)+body.reduce((s,r)=>s+rowsHeight(r),0)+p.size*S*k*.6;if(height<=room||k<.35)break;k*=.92}
  let y=top;writeRows(g,head,left,y,width,p.align,prog(T.lead+.3,T.head||1),time);y+=rowsHeight(head)+p.size*S*k*.6;
  T.lines.forEach((l,i)=>{writeRows(g,body[i],left,y,width,p.align,prog(l.start,Math.min(writeTime(l.w)*1.2,l.sec*.8)),time);y+=rowsHeight(body[i])});
  if(p.title||T.lines.length)hit('solve',left+width/2,(top+y)/2,width,Math.max(20,y-top));
  /* four options */
  const c=p.mc;if(p.mcq&&(all||(time>=T.appear&&!(c.dur&&time>=T.appear+c.dur)))){const cols=c.w>60&&W>H?2:1,n=Math.ceil(4/cols),px=c.size*S,bh=px*1.7*c.h/100,gap=px*.35,gw=W*c.w/100,bw=(gw-(cols-1)*gap)/cols,gx=clamp(W*c.x-gw/2,0,Math.max(0,W-gw)),gh=n*bh+(n-1)*gap,gy=auto?Math.min(y+px*.5,H-gh-px*.3):H*c.y;
    g.save();if(!all)animate(g,c.anim,time-T.appear,gx+gw/2,gy+gh/2,W);
    p.opts.forEach((o,i)=>{const x=gx+(i%cols)*(bw+gap),yy=gy+Math.floor(i/cols)*(bh+gap),ok=(all||time>=T.reveal)&&i===+p.correct;
      g.fillStyle=ok?c.ok:c.fill;g.strokeStyle=ok?c.ok:'#94a3b8';g.lineWidth=U/240;roundRect(g,x,yy,bw,bh,bh*.18);g.fill();g.stroke();
      const rows=layout(g,{text:'ABCD'[i]+')  '+o,size:c.size,color:ok?'#ffffff':c.text,font:c.font,bold:c.bold||ok,italic:c.italic},1e9,S);
      writeRows(g,rows,x+px*.55,yy+(bh-rowsHeight(rows))/2,bw-px*1.1,c.align,prog(T.appear+.25+i*.3,.5),time)});
    g.restore();hit('mcq',gx+gw/2,gy+gh/2,gw,gh)}
  /* text boxes */
  for(const m of p.items.filter(m=>m.type==='text')){const [a,b]=itemSpan(T,m);if(!all&&(time<a||time>=b))continue;const w=m.w*W,rows=layout(g,m,w,S),h=rowsHeight(rows),cx=m.x*W,cy=m.y*H;
    g.save();if(!all)animate(g,m.anim,time-a,cx,cy,W);g.translate(cx,cy);g.rotate(m.rot*Math.PI/180);
    writeRows(g,rows,-w/2,-h/2,w,m.align,m.hand?prog(a,writeTime(m.text)):1,time);g.restore();hit(m.id,cx,cy,w,h,m.rot,m)}
  const tm=p.timer;if(tm.on&&(all||(time>=T.ts&&time<T.reveal))){const s=Math.max(1,+tm.sec||1),rest=all?s:clamp(T.reveal-time,0,s),r=W*tm.size/200,x=tm.x*W,yy=tm.y*H;
    g.beginPath();g.arc(x,yy,r,0,7);g.fillStyle='#fff';g.fill();g.lineWidth=r*.18;g.strokeStyle='#e5e7eb';g.stroke();
    g.beginPath();g.arc(x,yy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*rest/s);g.strokeStyle=tm.color;g.stroke();
    g.fillStyle=tm.color;g.textAlign='center';g.textBaseline='middle';g.font=font(r*.9,{bold:true});g.fillText(String(Math.ceil(rest)),x,yy);hit('timer',x,yy,r*2,r*2)}
  if(V.pen&&!all&&pens.length){const last=pens[pens.length-1];drawPen(g,last)}}

const A=document.createElement('canvas'),B=document.createElement('canvas');
let quality=1;
function setSize(){const q=exporting?quality:.75,[w,h]={'9:16':[720,1280],'16:9':[1280,720],'1:1':[720,720]}[V.ratio].map(n=>Math.round(n*q/2)*2);if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h}}
/* video items follow the timeline */
function videoTime(T,m,lt){const v=vid(m.blob);return clamp(lt-T.lead-m.delay,.01,Math.max(.01,(v.duration||1)-.05))}
function syncVideos(){const [i,lt]=pageAt(t),p=V.pages[i],T=timing(p),live=new Set();
  for(const m of p.items){if(m.type!=='video')continue;const v=vid(m.blob),[a,b]=itemSpan(T,m),on=lt>=a&&lt<b,want=videoTime(T,m,lt);live.add(v);
    if(playing){if(on&&want<(v.duration||1)-.1){if(Math.abs(v.currentTime-want)>.35)v.currentTime=want;if(v.paused)v.play().catch(()=>{})}else v.pause()}
    else{v.pause();const s=scrub?want:.01;if(Math.abs(v.currentTime-s)>.05&&!v.seeking)v.currentTime=s}}
  vids.forEach(v=>{if(!live.has(v))v.pause()})}
const editing=()=>!playing&&!exporting&&!scrub;
function draw(){if(!V)return;setSize();hits=[];const W=stage.width,H=stage.height,[i,lt]=pageAt(t),p=V.pages[i];
  if(!exporting)syncVideos();
  if(i>0&&lt<.6&&V.transition!=='none'&&!editing()){A.width=B.width=W;A.height=B.height=H;const a=A.getContext('2d'),b=B.getContext('2d'),prev=V.pages[i-1];
    drawPage(a,prev,timing(prev).dur-.001,false);drawPage(b,p,lt,false);const k=lt/.6;ctx.clearRect(0,0,W,H);
    if(V.transition==='slide'){ctx.drawImage(A,-W*k,0);ctx.drawImage(B,W*(1-k),0)}else{ctx.drawImage(A,0,0);ctx.globalAlpha=k;const s=V.transition==='zoom'?.5+.5*k:1;ctx.drawImage(B,W*(1-s)/2,H*(1-s)/2,W*s,H*s);ctx.globalAlpha=1}
  }else drawPage(ctx,p,lt,editing());
  const L=img(P.logo);if(L){let w=Math.min(W,H)*P.wm/100,h=w*L.height/L.width;if(h>w){w*=w/h;h=w*L.height/L.width}ctx.drawImage(L,W-w-W*.025,W*.025,w,h)}
  drawSel();$('#clock').textContent=t.toFixed(1)+' / '+total().toFixed(1)+'s'}

/* ---------- selection, move, resize, rotate ---------- */
const selBox=()=>sel&&hits.find(h=>h.key===sel.key);
const local=(h,x,y)=>{const a=-h.rot*Math.PI/180,dx=x-h.cx,dy=y-h.cy;return [dx*Math.cos(a)-dy*Math.sin(a),dx*Math.sin(a)+dy*Math.cos(a)]};
const world=(h,x,y)=>{const a=h.rot*Math.PI/180;return [h.cx+x*Math.cos(a)-y*Math.sin(a),h.cy+x*Math.sin(a)+y*Math.cos(a)]};
const radius=()=>Math.min(stage.width,stage.height)*.028;
function handles(h){const r=radius(),inside=([x,y])=>[clamp(x,r,stage.width-r),clamp(y,r,stage.height-r)];return {size:inside(world(h,h.w/2,h.h/2)),turn:h.item?inside(world(h,0,-h.h/2-r*3)):null}}
function drawSel(){const h=selBox();if(!h||playing||exporting)return;const r=radius(),k=handles(h);ctx.save();ctx.translate(h.cx,h.cy);ctx.rotate(h.rot*Math.PI/180);ctx.setLineDash([r*.6,r*.4]);ctx.lineWidth=r*.2;ctx.strokeStyle='#ff4f8b';ctx.strokeRect(-h.w/2,-h.h/2,h.w,h.h);ctx.restore();
  const dot=([x,y],c,s)=>{ctx.beginPath();ctx.arc(x,y,r*1.1,0,7);ctx.fillStyle=c;ctx.fill();ctx.fillStyle='#fff';ctx.font=`${r*1.5}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(s,x,y)};
  dot(k.size,'#ff4f8b','⤡');if(k.turn)dot(k.turn,'#7c5cff','↻')}
let drag=null;const fingers=new Map();
const pos=e=>{const r=stage.getBoundingClientRect();return [(e.clientX-r.left)*stage.width/r.width,(e.clientY-r.top)*stage.height/r.height]};
function begin(mode,x,y){const h=selBox();if(!h)return;const p=V.pages[pi],o=h.item?Object.assign({},h.item):clone({mc:p.mc,timer:p.timer,size:p.size,textY:p.textY});drag={mode,x,y,h:Object.assign({},h),o,moved:false};
  if(mode==='pinch'){const [a,b]=[...fingers.values()];drag.d=Math.hypot(a[0]-b[0],a[1]-b[1])||1;drag.a=Math.atan2(b[1]-a[1],b[0]-a[0])}}
function resize(kx,ky){const {o,h}=drag,p=V.pages[pi],m=sel.item,k=Math.max(.15,(kx+ky)/2),W=stage.width;
  if(m){m.w=clamp(o.w*k,.06,1.6);if(m.type==='text'){m.w=Math.min(1,m.w);m.size=Math.round(clamp(o.size*k,10,200));if(o.st.length)m.st=o.st.map(s=>s&&s.size?Object.assign({},s,{size:Math.round(s.size*k)}):s)}}
  else if(sel.key==='timer')p.timer.size=Math.round(clamp(o.timer.size*k,6,45));
  else if(sel.key==='solve')p.size=Math.round(clamp(o.size*k,14,120));
  else{p.mc.w=Math.round(clamp(o.mc.w*kx,25,100));p.mc.h=Math.round(clamp(o.mc.h*ky,60,300));p.mc.x=(h.cx-h.w/2+W*p.mc.w/200)/W;p.mc.y=(h.cy-h.h/2)/stage.height}}
const snap=a=>{a=((a%360)+540)%360-180;const q=Math.round(a/45)*45;return Math.round(Math.abs(a-q)<5?q:a)};
stage.onpointerdown=e=>{if(playing||exporting)return;const [x,y]=pos(e);fingers.set(e.pointerId,[x,y]);stage.setPointerCapture(e.pointerId);
  if(fingers.size===2)return begin('pinch',x,y);
  if(scrub){scrub=false;draw()}pi=pageAt(t)[0];
  const h=selBox();if(h){const k=handles(h),near=c=>c&&Math.hypot(x-c[0],y-c[1])<radius()*2.4;if(near(k.size))return begin('size',x,y);if(near(k.turn))return begin('turn',x,y);
    const [lx,ly]=local(h,x,y);if(Math.abs(lx)<=h.w/2&&Math.abs(ly)<=h.h/2)return begin('move',x,y)}
  /* first tap only selects, so nothing moves by accident */
  const found=[...hits].reverse().find(h=>{const [lx,ly]=local(h,x,y);return Math.abs(lx)<=h.w/2&&Math.abs(ly)<=h.h/2});
  sel=found?{key:found.key,item:found.item}:null;if(found)tab=found.item?(found.item.type==='text'?'text':'media'):found.key==='solve'?'solve':'mcq';refresh()};
stage.onpointermove=e=>{if(!fingers.has(e.pointerId))return;const [x,y]=pos(e);fingers.set(e.pointerId,[x,y]);if(!drag||!sel)return;const {o,h}=drag,m=sel.item,p=V.pages[pi],W=stage.width,H=stage.height;
  if(!drag.moved&&drag.mode!=='pinch'&&Math.hypot(x-drag.x,y-drag.y)<W*.015)return;drag.moved=true;
  if(drag.mode==='pinch'){const [a,b]=[...fingers.values()];if(!b)return;const k=Math.hypot(a[0]-b[0],a[1]-b[1])/drag.d;resize(k,k);if(m)m.rot=snap(o.rot+(Math.atan2(b[1]-a[1],b[0]-a[0])-drag.a)*180/Math.PI)}
  else if(drag.mode==='turn')m.rot=snap(Math.atan2(y-h.cy,x-h.cx)*180/Math.PI+90);
  else if(drag.mode==='size'){if(sel.key==='mcq')resize(Math.max(.1,(x-(h.cx-h.w/2))/h.w),Math.max(.1,(y-(h.cy-h.h/2))/h.h));else{const k=Math.hypot(x-h.cx,y-h.cy)/(Math.hypot(drag.x-h.cx,drag.y-h.cy)||1);resize(k,k)}}
  else{const dx=(x-drag.x)/W,dy=(y-drag.y)/H;if(m){m.x=clamp(o.x+dx,0,1);m.y=clamp(o.y+dy,0,1)}else if(sel.key==='solve')p.textY=clamp(o.textY+dy,.01,.8);else if(sel.key==='timer'){p.timer.x=clamp(o.timer.x+dx,0,1);p.timer.y=clamp(o.timer.y+dy,0,1)}else{p.mc.x=clamp(h.cx/W+dx,0,1);p.mc.y=clamp((h.cy-h.h/2)/H+dy,0,.95)}}
  draw()};
stage.onpointerup=stage.onpointercancel=e=>{fingers.delete(e.pointerId);if(drag){const moved=drag.moved;drag=null;if(moved){save();panel();timeline()}}};

/* ---------- preview, record ---------- */
const playIcon=()=>$('#play').textContent=playing?'❚❚':'▶';
function stop(){if(!playing)return;const s=playing;playing=null;cancelAnimationFrame(s.raf);s.nodes.forEach(n=>{try{n.stop()}catch(e){}});vids.forEach(v=>v.pause());playIcon();if(s.done)s.done();scrub=true;draw()}
const tickTimes=()=>V.pages.reduce((a,p,i)=>{if(p.timer.tick&&p.timer.on){const T=timing(p),base=pageStart(i);for(let x=T.ts;x<T.reveal-.05;x+=1)a.push(base+x)}return a},[]);
/* every sound of the video: voice pieces, video sound, ticks */
async function sounds(){const list=[];
  for(const c of V.clips){try{const v=await voice(c);list.push({at:c.start,buf:v.buf,off:v.off,len:v.len,vol:c.vol})}catch(e){}}
  for(let i=0;i<V.pages.length;i++){const p=V.pages[i],T=timing(p),base=pageStart(i);for(const m of p.items){if(m.type!=='video'||!m.vol)continue;try{const b=await decode(m.blob),[a,z]=itemSpan(T,m);list.push({at:base+a,buf:b,off:0,len:Math.min(b.duration,Math.min(z,T.dur)-a),vol:m.vol/100})}catch(e){}}}
  return list}
function schedule(ac,list,ticks,from,t0){const nodes=[];
  for(const s of list){if(s.at+s.len<=from)continue;const n=ac.createBufferSource(),g=ac.createGain(),skip=Math.max(0,from-s.at);n.buffer=s.buf;g.gain.value=s.vol;n.connect(g);g.connect(ac.destination);n.start(t0+Math.max(0,s.at-from),s.off+skip,s.len-skip);nodes.push(n)}
  for(const at of ticks){const x=at-from;if(x<0)continue;const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=900;g.gain.setValueAtTime(.15,t0+x);g.gain.exponentialRampToValueAtTime(.001,t0+x+.08);o.connect(g);g.connect(ac.destination);o.start(t0+x);o.stop(t0+x+.1);nodes.push(o)}
  return nodes}
async function start(opt){opt=opt||{};stop();const from=opt.from!=null?opt.from:(t>=total()-.05?0:t),ac=audio();await ac.resume();const list=opt.quiet?[]:await sounds(),t0=ac.currentTime+.12,end=total();
  const s=playing={nodes:opt.quiet?[]:schedule(ac,list,tickTimes(),from,t0),done:opt.done};playIcon();
  (function loop(){if(playing!==s)return;t=Math.min(end,from+Math.max(0,ac.currentTime-t0));draw();$('#tl').scrollLeft=t*PX;
    if(opt.prompt){const [i,lt]=pageAt(t),p=V.pages[i],T=timing(p),l=[...T.lines].reverse().find(l=>lt>=l.start);
      $('#toast').textContent=lt>=T.reveal&&p.mcq?p.after:lt>=T.appear&&(p.mcq||p.timer.on)?p.before:l?(l.say||l.w):p.title;$('#toast').classList.remove('hide')}
    if(t>=end){stop();t=end}else s.raf=requestAnimationFrame(loop)})()}
$('#play').onclick=()=>playing?stop():start();
let recorder=null;
async function addClip(blob,name,at){try{const b=await decode(blob);const c={id:uid(),blob,name,start:at,in:0,out:b.duration,vol:1,speed:1};V.clips.push(c);selClip=c;save();refresh()}catch(e){tell('This audio file cannot be read.')}}
async function record_(){if(recorder){stop();return}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){return tell('Microphone not available. Allow microphone for MyReels in phone settings, or add an audio file.')}
  const at=t>=total()-.05?0:t,chunks=[],mr=new MediaRecorder(stream);recorder=mr;
  mr.ondataavailable=e=>chunks.push(e.data);
  mr.onstop=()=>{stream.getTracks().forEach(x=>x.stop());recorder=null;$('#toast').classList.add('hide');addClip(new Blob(chunks,{type:mr.mimeType}),'Voice '+(V.clips.length+1),at)};
  mr.start();await start({from:at,quiet:true,prompt:true,done:()=>mr.state!=='inactive'&&mr.stop()});panel()}
function cut(){stop();const c=[selClip,...V.clips].find(c=>c&&V.clips.includes(c)&&t>c.start+.1&&t<c.start+clipLen(c)-.1);if(!c)return toast('Slide the white line into a voice block first');
  const at=c.in+(t-c.start)*(c.speed||1),d=Object.assign({},c,{id:uid(),start:t,in:at});c.out=at;V.clips.push(d);selClip=d;save();refresh();toast('Cut. Tap a piece to select it.')}

/* ---------- timeline: the white line stays in the middle, slide the blocks under it ---------- */
const PX=34;
function timeline(){const tl=$('#tl'),inner=$('#tlin'),half=tl.clientWidth/2;inner.innerHTML='';inner.style.width=(total()*PX+half*2)+'px';
  V.pages.forEach((p,i)=>inner.append(el('div',{className:'blk pg',textContent:'Page '+(i+1),style:`left:${half+pageStart(i)*PX}px;width:${timing(p).dur*PX-2}px`,onclick:()=>goPage(i)})));
  V.clips.forEach(c=>{const w=Math.max(14,clipLen(c)*PX),d=el('div',{className:'blk vc'+(c===selClip?' sel':''),style:`left:${half+c.start*PX}px;width:${w}px`,onclick:()=>{selClip=c;tab='voice';refresh()}});
    const cv=el('canvas',{width:Math.min(4000,Math.round(w)),height:32});d.append(cv,c.name+(c.speed!==1?' ×'+c.speed:''));inner.append(d);
    decode(c.blob).then(b=>{const g=cv.getContext('2d'),a=b.getChannelData(0),r=b.sampleRate;g.fillStyle='#fff';for(let x=0;x<cv.width;x++){let m=0;const s=Math.floor((c.in+x/PX*c.speed)*r),n=Math.floor(r/PX*c.speed);for(let k=0;k<n;k+=60)m=Math.max(m,Math.abs(a[s+k]||0));g.fillRect(x,16-m*15,1,m*30+1)}}).catch(()=>{})});
  tl.scrollLeft=t*PX}
$('#tl').onscroll=()=>{if(playing||exporting||!V)return;const x=$('#tl').scrollLeft;if(Math.abs(x-t*PX)<2)return;t=clamp(x/PX,0,total());scrub=true;const i=pageAt(t)[0];if(i!==pi){pi=i;sel=null;pageChips();panel()}redraw()};

/* ---------- controls ---------- */
const active=()=>{const e=document.activeElement;return e&&/INPUT|TEXTAREA/.test(e.tagName)&&e.type!=='checkbox'};
const changed=(rebuild)=>{stop();scrub=false;save();if(!V)return;draw();if(rebuild)panel();else{clearTimeout(changed.t);changed.t=setTimeout(timeline,300)}};
const card=(title,...kids)=>el('div',{className:'card'},title?el('h3',{textContent:title}):null,...kids);
const row=(...kids)=>el('div',{className:'row'},...kids);
const field=(label,control)=>el('div',{className:'f'},el('span',{textContent:label}),control);
/* − number + */
function stepper(label,get,set,o){o=o||{};const step=o.step||1,min=o.min!=null?o.min:0,max=o.max!=null?o.max:999,round=v=>Math.round(v*100)/100;
  const i=el('input',{type:'number',inputMode:'decimal',value:round(get())});const apply=v=>{if(isNaN(v))return;v=round(clamp(v,min,max));set(v);changed();return v};
  i.onchange=()=>{const v=apply(parseFloat(i.value));i.value=v==null?round(get()):v};
  const bump=d=>()=>{i.value=apply(round(+get()+d*step))};return field(label,el('div',{className:'step'},btn('−',bump(-1)),i,btn('+',bump(1))))}
function select(label,options,get,set){const s=el('select');options.forEach(o=>s.add(new Option(Array.isArray(o)?o[1]:o,Array.isArray(o)?o[0]:o)));s.value=get();s.onchange=()=>{set(s.value);changed(true)};return field(label,s)}
function check(label,get,set){const c=el('input',{type:'checkbox',checked:!!get()});c.onchange=()=>{set(c.checked);changed(true)};return el('label',{className:'f'},el('span',{textContent:label}),c)}
function input(label,get,set,area){const e=el(area?'textarea':'input',area?{rows:area}:{type:'text'});e.value=get();e.oninput=()=>{set(e.value);changed()};return el('div',{},el('span',{className:'lbl',textContent:label}),e)}
/* ready colours plus any colour */
function hsl2hex(h,s,l){const a=s*Math.min(l,100-l)/10000,f=n=>{const k=(n+h/30)%12,c=l/100-a*Math.max(-1,Math.min(k-3,9-k,1));return Math.round(c*255).toString(16).padStart(2,'0')};return '#'+f(0)+f(8)+f(4)}
function hex2hsl(hex){const n=parseInt(hex.slice(1),16),r=(n>>16)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;let h=0;if(d){h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360}return [Math.round(h),Math.round(d?d/(1-Math.abs(2*l-1))*100:0),Math.round(l*100)]}
const pickColor=start=>modal((box,done)=>{const v=hex2hsl(start),view=el('div',{style:'height:56px;border-radius:12px'}),code=el('input',{type:'text',maxLength:7});let hex=start;
  const bars=[['Color',360],['Strength',100],['Light',100]].map(([name,max],i)=>{const r=el('input',{type:'range',min:0,max,value:v[i]});r.oninput=()=>{v[i]=+r.value;hex=hsl2hex(...v);paint()};box.append(el('span',{className:'lbl',textContent:name}),r);return r});
  const paint=(typed)=>{view.style.background=hex;if(!typed)code.value=hex;bars[1].style.accentColor=hex};
  code.oninput=()=>{if(/^#[0-9a-f]{6}$/i.test(code.value)){hex=code.value.toLowerCase();hex2hsl(hex).forEach((n,i)=>{v[i]=n;bars[i].value=n});paint(true)}};
  box.append(el('span',{className:'lbl',textContent:'Color code'}),code,el('div',{style:'margin-top:10px'},view),row(btn('Cancel',()=>done(null)),btn('Use color',()=>done(hex),'pri')));paint()});
function colors(label,get,set){const wrap=el('div',{className:'sws'}),mark=()=>[...wrap.children].forEach(b=>b.classList.toggle('on',b.dataset.c===get()));
  const custom=el('button',{className:'sw custom',title:'Custom color',onclick:async()=>{const c=await pickColor(get());if(c){set(c);changed();mark()}}});wrap.append(custom);
  COLORS.forEach(c=>{const b=el('button',{className:'sw',onclick:()=>{set(c);changed();mark()}});b.style.background=c;b.dataset.c=c;wrap.append(b)});mark();
  [...wrap.children].forEach(keepFocus);return el('div',{},el('span',{className:'lbl',textContent:label+'  (rainbow circle = custom)'}),wrap)}
const keepFocus=b=>b.onpointerdown=e=>e.preventDefault();
/* bold, italic, alignment, font, size, colour. style(key) reads, apply(key,value) writes */
function styleControls(style,apply,o){o=o||{};const bar=el('div',{className:'seg'});
  const toggle=(k,text)=>{const b=btn(text,()=>{apply(k,!style(k));b.classList.toggle('on',!!style(k));changed()},style(k)?'on':'');keepFocus(b);return b};
  bar.append(toggle('bold','B'),toggle('italic','I'));
  [['left','⇤ Left'],['center','↔ Center'],['right','Right ⇥']].forEach(([a,text])=>{const b=btn(text,()=>{apply('align',a);changed(true)},style('align')===a?'on':'');keepFocus(b);bar.append(b)});
  return [bar,select('Font',Object.keys(FONTS),()=>style('font'),v=>apply('font',v)),stepper('Text size',()=>style('size'),v=>apply('size',v),{min:10,max:200,step:2}),colors(o.colorLabel||'Text color',()=>style('color'),v=>apply('color',v))]}
const timingControls=(m,o)=>card('Time & animation',stepper('Delay: starts after (s)',()=>m.delay||0,v=>m.delay=v,{step:.5,max:600}),stepper('Duration (s), 0 = to page end',()=>m.dur,v=>m.dur=v,{step:.5,max:600}),select('Entrance',ANIMS,()=>m.anim,v=>m.anim=v));
function copyText(text){if(N&&N.copy)N.copy(text);else if(navigator.clipboard)navigator.clipboard.writeText(text).catch(()=>{});toast('Text copied')}
function duplicate(){const p=V.pages[pi],m=sel.item,d=Object.assign({},m,{id:uid(),x:clamp(m.x+.04,0,1),y:clamp(m.y+.05,0,1)});if(m.st)d.st=m.st.map(s=>s&&Object.assign({},s));p.items.push(d);sel={key:d.id,item:d};changed(true)}
function removeItem(){const p=V.pages[pi];p.items=p.items.filter(x=>x!==sel.item);sel=null;changed(true)}
const itemButtons=(m,extra)=>row(...extra,btn('Duplicate',duplicate),btn('To front',()=>{const p=V.pages[pi];p.items=p.items.filter(x=>x!==m).concat(m);changed()}),btn('Delete',removeItem,'red'));

/* text box: styles go to the selected words when some are selected, otherwise to the whole box */
let range=[0,0];
function textPanel(out,p){const m=sel&&sel.item&&sel.item.type==='text'?sel.item:null;
  out.append(row(btn('＋ Add text box',()=>{stop();const d=textItem({color:p.color,y:.72});p.items.push(d);sel={key:d.id,item:d};t=pageStart(pi);changed(true)},'pri grow')));
  if(!m){const list=p.items.filter(x=>x.type==='text');list.forEach(x=>out.append(row(btn(x.text.slice(0,30)||'(empty)',()=>{sel={key:x.id,item:x};refresh()},'grow'))));
    out.append(el('p',{className:'note',textContent:'Tap a box on the video once to select it. Then drag to move, ⤡ to resize, ↻ to rotate.'}));return}
  const ta=el('textarea',{rows:3,value:m.text}),note=el('p',{className:'note'});range=[0,0];
  const track=()=>{range=[ta.selectionStart,ta.selectionEnd];note.textContent=range[1]>range[0]?'Style buttons change the selected part only':'Select some words to style only those words'};
  ['select','keyup','pointerup','touchend','focus'].forEach(e=>ta.addEventListener(e,()=>setTimeout(track)));
  document.onselectionchange=()=>{if(document.activeElement===ta)track()};
  ta.oninput=()=>{const a=m.text,b=ta.value;let s=0;while(s<a.length&&s<b.length&&a[s]===b[s])s++;let e=0;while(e<a.length-s&&e<b.length-s&&a[a.length-1-e]===b[b.length-1-e])e++;
    const st=Array.from({length:a.length},(_, i)=>m.st[i]||null);st.splice(s,a.length-s-e,...Array(b.length-s-e).fill(st[s-1]||null));m.st=st;m.text=b;track();changed()};
  const part=()=>range[1]>range[0];
  const style=k=>{if(k!=='align'&&part()){const s=m.st[range[0]];if(s&&s[k]!==undefined)return s[k]}return m[k]};
  const apply=(k,v)=>{if(k!=='align'&&part()){for(let i=range[0];i<range[1];i++)m.st[i]=Object.assign({},m.st[i],{[k]:v});for(let i=0;i<m.st.length;i++)if(m.st[i]===undefined)m.st[i]=null}
    else{m[k]=v;if(k!=='align')m.st=m.st.map(s=>{if(!s)return s;const n=Object.assign({},s);delete n[k];return Object.keys(n).length?n:null})}};
  track();
  out.append(card('Text',ta,note,...styleControls(style,apply),itemButtons(m,[btn('Copy text',()=>copyText(part()?m.text.slice(...range):m.text))])),
    timingControls(m),card('Box',check('Write by hand',()=>m.hand,v=>m.hand=v),stepper('Box width (%)',()=>Math.round(m.w*100),v=>m.w=v/100,{min:10,max:100,step:5}),stepper('Rotate (°)',()=>m.rot,v=>m.rot=v,{min:-180,max:180,step:5})))}

function solvePanel(out,p){out.append(card('Question & solution',input('Question',()=>p.title,v=>p.title=v),input('Solution. Each line:  written | spoken | seconds',()=>p.lines,v=>p.lines=v,6),
  row(btn('Copy text',()=>copyText(p.title+'\n'+p.lines)))),
  card('Style',...styleControls(k=>p[k],(k,v)=>p[k]=v)),
  card('Time',stepper('Speaking speed (bigger = slower)',()=>p.pace,v=>p.pace=v,{min:.5,max:2,step:.1}),stepper('Extra time after this page (s)',()=>p.extra,v=>p.extra=v,{max:600})))}

function mcqPanel(out,p){const c=p.mc,tm=p.timer,ans=el('div',{className:'seg'});
  'ABCD'.split('').forEach((l,i)=>ans.append(btn(l,()=>{p.correct=i;changed(true)},+p.correct===i?'on':'')));
  const main=card('Options (MCQ)',check('Show four options',()=>p.mcq,v=>p.mcq=v),...[0,1,2,3].map(i=>input('Option '+'ABCD'[i],()=>p.opts[i],v=>p.opts[i]=v)),el('span',{className:'lbl',textContent:'Correct answer'}),ans,
    row(btn('Copy text',()=>copyText(p.opts.map((o,i)=>'ABCD'[i]+') '+o).join('\n'))),btn('Reset box place',()=>{Object.assign(c,{x:.5,y:null,w:80,h:100});changed(true)})));
  out.append(main,card('Box style',...styleControls(k=>k==='color'?c.text:c[k],(k,v)=>c[k==='color'?'text':k]=v),colors('Box color',()=>c.fill,v=>c.fill=v),colors('Correct answer color',()=>c.ok,v=>c.ok=v),
      stepper('Box width (%)',()=>c.w,v=>c.w=v,{min:25,max:100,step:5}),stepper('Box height (%)',()=>c.h,v=>c.h=v,{min:60,max:300,step:10})),
    card('Time & animation',check('Start right after the solution',()=>c.delay==null,v=>c.delay=v?null:Math.round(timing(p).appear-timing(p).lead)),
      c.delay==null?null:stepper('Delay: starts after (s)',()=>c.delay,v=>c.delay=v,{step:.5,max:600}),stepper('Duration (s), 0 = to page end',()=>c.dur,v=>c.dur=v,{step:.5,max:600}),select('Entrance',ANIMS,()=>c.anim,v=>c.anim=v)),
    card('Countdown timer',check('Round countdown timer',()=>tm.on,v=>tm.on=v),stepper('Seconds before answer turns green',()=>tm.sec,v=>tm.sec=v,{min:1,max:600}),stepper('Timer size',()=>tm.size,v=>tm.size=v,{min:6,max:45}),colors('Timer color',()=>tm.color,v=>tm.color=v),check('Tick sound',()=>tm.tick,v=>tm.tick=v),
      input('Say before the answer',()=>p.before,v=>p.before=v),input('Say after the answer',()=>p.after,v=>p.after=v)))}

function mediaPanel(out,p){const add=(accept,text,type)=>{const f=el('input',{type:'file',accept,hidden:true});f.onchange=()=>{const file=f.files[0];if(file)addMedia(file,type)};return el('label',{className:'btn pri grow'},text,f)};
  out.append(row(add('image/*','＋ Photo','image'),add('video/*','＋ Video','video')));const m=sel&&sel.item&&sel.item.type!=='text'?sel.item:null;
  if(!m){p.items.filter(x=>x.type!=='text').forEach((x,i)=>out.append(row(btn((x.type==='video'?'🎬 Video ':'🖼 Photo ')+(i+1),()=>{sel={key:x.id,item:x};refresh()},'grow'))));
    out.append(el('p',{className:'note',textContent:'Tap a photo or video once to select it. Then drag to move, ⤡ to resize, ↻ to rotate. Two fingers also resize and rotate.'}));return}
  const shapes=el('div',{className:'seg'});[['none','Original'],['square','Square'],['circle','Circle'],['round','Rounded']].forEach(([k,n])=>shapes.append(btn(n,()=>{m.shape=k;changed(true)},m.shape===k?'on':'')));
  const cropper=(label,k,other)=>stepper(label,()=>m[k],v=>m[k]=Math.min(v,90-m[other]),{max:80,step:2});
  out.append(card(m.type==='video'?'Video':'Photo',stepper('Size (%)',()=>Math.round(m.w*100),v=>m.w=v/100,{min:6,max:160,step:5}),stepper('Rotate (°)',()=>m.rot,v=>m.rot=v,{min:-180,max:180,step:5}),
      m.type==='video'?stepper('Video sound (%), 0 = mute',()=>m.vol,v=>m.vol=v,{max:200,step:10}):null,itemButtons(m,[btn('Turn 90°',()=>{m.rot=snap(m.rot+90);changed(true)})])),
    card('Crop',shapes,cropper('Cut from left (%)','cl','cr'),cropper('Cut from right (%)','cr','cl'),cropper('Cut from top (%)','ct','cb'),cropper('Cut from bottom (%)','cb','ct'),row(btn('Reset crop',()=>{Object.assign(m,{shape:'none',cl:0,cr:0,ct:0,cb:0});changed(true)}))),
    timingControls(m))}
/* shrink big photos so phones stay fast */
async function shrink(file){const i=new Image();i.src=url(file);await i.decode();const k=Math.min(1,1600/Math.max(i.width,i.height));if(k===1)return file;
  const c=el('canvas',{width:Math.round(i.width*k),height:Math.round(i.height*k)});c.getContext('2d').drawImage(i,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,file.type==='image/png'?'image/png':'image/jpeg',.9))}
async function addMedia(file,type){stop();toast('Adding…');try{let blob=file,extra={};
    if(type==='image'){blob=await shrink(file);img(blob);await imgs.get(blob).ready}else{blob=file.slice(0,file.size,file.type||'video/mp4');const v=vid(blob);await v.ready;if(!v.videoWidth)throw 0;const d=Math.round(v.duration*10)/10;extra={dur:isFinite(d)?d:0,w:.8,y:.55}}
    const m=mediaItem(type,blob,extra);V.pages[pi].items.push(m);sel={key:m.id,item:m};t=pageStart(pi);changed(true)}catch(e){tell(type==='video'?'This video cannot be read. Try an MP4 video.':'This picture cannot be read.')}}

function voicePanel(out){const f=el('input',{type:'file',accept:'audio/*',hidden:true});f.onchange=()=>{const a=f.files[0];if(a)addClip(a.slice(0,a.size,a.type),a.name.slice(0,18),t>=total()-.05?0:t)};
  out.append(row(btn(recorder?'■ Stop':'🎙 Record',record_,'pri grow'),el('label',{className:'btn'},'Add audio',f),btn('✂ Cut',cut,'grow')),el('p',{className:'note',textContent:'Slide the timeline so the white line is where you want, then press ✂ Cut. Tap a piece to delete or change it.'}));
  const c=selClip&&V.clips.includes(selClip)?selClip:null;if(!c)return;
  out.append(card(c.name+'  •  '+clipLen(c).toFixed(1)+'s',row(btn('Move to white line',()=>{c.start=t;changed(true);timeline()}),btn('Delete',()=>{V.clips=V.clips.filter(x=>x!==c);selClip=null;changed(true);timeline()},'red')),
    stepper('Speed (1 = normal)',()=>c.speed,v=>{c.speed=v},{min:.5,max:2,step:.1}),stepper('Volume (%)',()=>Math.round(c.vol*100),v=>c.vol=v/100,{max:200,step:10})))}

const thumbs=[];PATTERNS.slice(0,6).forEach(pattern=>PAPERS.forEach(([paper,line])=>thumbs.push({paper,line,pattern})));
function bgPanel(out,p){const b=p.bg,grid=el('div',{className:'bgs'});
  thumbs.forEach(th=>{const c=el('canvas',{width:60,height:80,className:!b.img&&b.paper===th.paper&&b.pattern===th.pattern&&b.line===th.line?'on':''});drawPattern(c.getContext('2d'),th,60,80,13);c.onclick=()=>{Object.assign(b,th,{img:null});changed(true)};grid.append(c)});
  const f=el('input',{type:'file',accept:'image/*',hidden:true});f.onchange=async()=>{if(!f.files[0])return;try{b.img=await shrink(f.files[0]);img(b.img);changed(true)}catch(e){tell('This picture cannot be read.')}};
  out.append(card('36 ready backgrounds',grid),card('My own colors',select('Pattern',PATTERNS,()=>b.pattern,v=>b.pattern=v),colors('Paper color',()=>b.paper,v=>{b.paper=v;b.img=null}),colors('Line color',()=>b.line,v=>b.line=v),stepper('Box size of pattern',()=>b.cell,v=>b.cell=v,{min:15,max:150,step:5})),
    card('Picture from gallery',row(el('label',{className:'btn pri'},'Choose picture',f),b.img?btn('Remove',()=>{b.img=null;changed(true)},'red'):null),b.img?stepper('Picture size (%)',()=>b.zoom,v=>b.zoom=v,{min:30,max:400,step:10}):null,b.img?stepper('Make lighter (%)',()=>b.fade,v=>b.fade=v,{max:90,step:5}):null),
    row(btn('Use this background on all pages',()=>{V.pages.forEach(x=>x.bg=Object.assign({},b));changed();toast('Done')},'grow')))}

function videoPanel(out){out.append(card('Video',select('Shape',[['9:16','Tall (Reels)'],['16:9','Wide'],['1:1','Square']],()=>V.ratio,v=>V.ratio=v),select('Page change effect',[['none','None'],['fade','Fade'],['slide','Slide'],['zoom','Zoom']],()=>V.transition,v=>V.transition=v),
    stepper('Extra time at video start (s)',()=>V.lead,v=>V.lead=v,{max:600}),stepper('Extra time at video end (s)',()=>V.tail,v=>V.tail=v,{max:600}),check('Show pen while writing',()=>V.pen,v=>V.pen=v)),
  card('Save',select('Quality',[['1','HD 720p (faster)'],['1.5','Full HD 1080p']],()=>String(quality),v=>quality=+v),row(btn('Export video',exportVideo,'pri grow'),btn('Save page as picture',savePicture))))}

const PANELS={text:textPanel,solve:solvePanel,mcq:mcqPanel,media:mediaPanel,voice:voicePanel,bg:bgPanel,video:videoPanel};
let panelKey='';
function panel(){const out=$('#panel'),key=tab+'|'+pi+'|'+(sel?sel.key:''),top=key===panelKey?out.scrollTop:0;if(document.activeElement)document.activeElement.blur();out.innerHTML='';PANELS[tab](out,V.pages[pi]);out.scrollTop=top;panelKey=key}
TABS.forEach(([k,icon,name])=>{const b=el('button',{onclick:()=>{tab=k;if(sel&&sel.item&&!((k==='text'&&sel.item.type==='text')||(k==='media'&&sel.item.type!=='text')))sel=null;refresh()}},el('b',{textContent:icon}),name);b.dataset.tab=k;$('#tabs').append(b)});
function pageChips(){const box=$('#pages');box.innerHTML='';V.pages.forEach((p,i)=>box.append(btn(String(i+1),()=>goPage(i),i===pi?'on':'')))}
function refresh(){pageChips();[...$('#tabs').children].forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));panel();timeline();draw()}
function goPage(i){stop();pi=i;sel=null;scrub=false;t=pageStart(i);refresh()}
$('#addPg').onclick=()=>{const o=V.pages[pi],p=Object.assign(newPage(),{title:'New question',lines:'',opts:['','','',''],before:'',after:'',color:o.color,size:o.size,font:o.font,bold:o.bold,italic:o.italic,align:o.align,bg:Object.assign({},o.bg),mc:Object.assign({},o.mc,{x:.5,y:null,delay:null}),timer:Object.assign({},o.timer)});V.pages.splice(pi+1,0,p);save();tab='solve';goPage(pi+1)};
$('#pgMenu').onclick=()=>modal((box,done)=>{const act=fn=>()=>{done();fn()},move=d=>{const j=pi+d;if(j<0||j>=V.pages.length)return;const a=V.pages[pi];V.pages[pi]=V.pages[j];V.pages[j]=a;save();goPage(j)};
  box.append(el('p',{textContent:'Page '+(pi+1)}),row(btn('Duplicate page',act(()=>{const d=clone(V.pages[pi]);d.id=uid();d.items.forEach(m=>m.id=uid());V.pages.splice(pi+1,0,d);save();goPage(pi+1)}),'grow')),row(btn('◀ Move earlier',act(()=>move(-1)),'grow'),btn('Move later ▶',act(()=>move(1)),'grow')),
    row(btn('Delete page',act(async()=>{if(V.pages.length<2)return toast('A video needs one page');if(await sure('Delete page '+(pi+1)+'?')){V.pages.splice(pi,1);save();goPage(Math.max(0,pi-1))}}),'red grow')),row(btn('Close',()=>done())))});
$('#undo').onclick=()=>travel(-1);$('#redo').onclick=()=>travel(1);
document.addEventListener('focusin',e=>{if(e.target.matches('textarea,input[type=text],input[type=number]')&&$('#modal').classList.contains('hide'))document.body.classList.add('typing')});
document.addEventListener('focusout',()=>setTimeout(()=>{if(!active())document.body.classList.remove('typing')},150));

/* ---------- save video and picture ---------- */
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return btoa(s)};
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
const safe=n=>n.replace(/[\\/:*?"<>|]/g,' ').trim()||'video';
async function saveFile(blob,name){if(!N){const a=el('a',{href:url(blob),download:name});document.body.append(a);a.click();a.remove();return}
  if(!N.begin(name,blob.type||'application/octet-stream'))return tell('Could not save. Allow storage access and try again.');
  for(let i=0;i<blob.size;i+=393216)if(!N.chunk((await toData(blob.slice(i,i+393216))).split(',')[1])){N.end(false);return tell('Saving failed. Check free space.')}
  tell(N.end(true)?'Saved: '+name:'Saving failed.')}
function savePicture(){stop();const keep=sel;sel=null;scrub=false;exporting=true;const i=pageAt(t)[0];setSize();hits=[];drawPage(ctx,V.pages[i],timing(V.pages[i]).dur,true);
  const L=img(P.logo);if(L){const w=Math.min(stage.width,stage.height)*P.wm/100;ctx.drawImage(L,stage.width*.975-w,stage.width*.025,w,w*L.height/L.width)}
  stage.toBlob(b=>{exporting=false;sel=keep;draw();saveFile(b,safe(V.name)+' page '+(i+1)+'.png')},'image/png')}
async function mixSound(dur){const rate=44100,oc=new OfflineAudioContext(1,Math.ceil(dur*rate),rate);schedule(oc,await sounds(),tickTimes(),0,0);
  const f=(await oc.startRendering()).getChannelData(0),out=new Int16Array(f.length);for(let i=0;i<f.length;i++)out[i]=Math.max(-1,Math.min(1,f[i]))*32767;return new Uint8Array(out.buffer)}
/* a picture that cannot have changed since the last frame is not drawn again */
function stillKey(i,lt){const p=V.pages[i],T=timing(p),near=(a,len)=>lt>=a-.05&&lt<a+len+.05;
  if(i>0&&lt<.65)return null;if(p.timer.on&&near(T.ts,T.reveal-T.ts))return null;if(p.title&&near(T.lead+.3,T.head))return null;
  if(T.lines.some(l=>near(l.start,Math.min(writeTime(l.w)*1.2,l.sec*.8))))return null;if(p.mcq&&near(T.appear,1.7))return null;
  let key=i+'|'+T.lines.filter(l=>lt>=l.start).length+'|'+(lt>=T.appear)+(lt>=T.reveal)+(p.mc.dur&&lt>=T.appear+p.mc.dur);
  for(const m of p.items){const [a,b]=itemSpan(T,m),on=lt>=a&&lt<b;if(on&&m.type==='video')return null;if(near(a,m.type==='text'&&m.hand?Math.max(.5,writeTime(m.text)):.5))return null;key+=on?'1':'0'}
  return key}
let cancelled=false;
async function exportVideo(){if(exporting)return;if(!N){return tell('Video export works in the installed MyReels app.')}
  stop();record();const fps=24,keepT=t,keepSel=sel;sel=null;scrub=false;exporting=true;cancelled=false;
  const status=el('p',{textContent:'Preparing…'});modal(box=>box.append(status,el('div',{className:'row'},btn('Cancel',()=>cancelled=true,'red'))));const lock=modal.cancel;modal.cancel=()=>cancelled=true;
  const check=ok=>{if(!ok)throw new Error(N.lastError())};let done=false,message='';
  try{const all=V.pages.reduce((a,p)=>a.concat(p.items),[]);for(const m of all){if(m.type==='video')await vid(m.blob).ready;if(m.type==='image'){img(m.blob);await imgs.get(m.blob).ready}}
    await Promise.all([...imgs.values()].map(i=>i.ready));if(document.fonts)await document.fonts.ready;
    const dur=total();t=0;draw();check(N.videoStart(stage.width,stage.height,fps,quality>1?8e6:4e6));
    const pcm=await mixSound(dur);for(let i=0;i<pcm.length;i+=262144)check(N.videoSound(b64(pcm.subarray(i,i+262144))));check(N.videoSoundEnd());
    const n=Math.ceil(dur*fps);let last=null,lastKey=null;
    for(let f=0;f<n;f++){if(cancelled)throw new Error('cancelled');t=f/fps;const [i,lt]=pageAt(t),key=stillKey(i,lt);
      if(key!==null&&key===lastKey)check(N.videoFrame(''));else{const p=V.pages[i],T=timing(p);for(const m of p.items)if(m.type==='video'){const [a,b]=itemSpan(T,m);if(lt>=a&&lt<b)await seek(vid(m.blob),videoTime(T,m,lt))}
        draw();const data=stage.toDataURL('image/jpeg',.9);check(N.videoFrame(data===last?'':data.slice(data.indexOf(',')+1)));last=data}
      lastKey=key;if(f%12===0){status.textContent='Making video… '+Math.round(f*100/n)+'%';await new Promise(r=>setTimeout(r))}}
    status.textContent='Saving…';await new Promise(r=>setTimeout(r,30));check(N.videoFinish(safe(V.name)+'.mp4'));done=true;message=dur.toFixed(1)+'s video saved in your gallery, folder MyReels.';
  }catch(e){N.cancel();message=cancelled?'Cancelled.':'Could not make the video: '+e.message}
  exporting=false;t=keepT;sel=keepSel;draw();lock();
  modal((box,close)=>box.append(el('p',{textContent:(done?'✅ ':'')+message}),el('div',{className:'row'},btn('Close',()=>close()),done?btn('▶ Watch',()=>N.open()):null,done?btn('Share',()=>N.share(),'pri'):null)));window.lastExport=message}
$('#export').onclick=exportVideo;

/* ---------- screens ---------- */
function show(id,title){stop();['home','proj','edit'].forEach(s=>$('#'+s).classList.toggle('hide',s!==id));$('#back').classList.toggle('hide',id==='home');$('#htools').classList.toggle('hide',id!=='edit');$('#htitle').textContent=title}
function listItem(list,icon,label,sub,open,rename,del){list.append(el('div',{className:'card row'},el('button',{className:'grow',style:'text-align:left',onclick:open},icon+'  '+label,el('div',{className:'note',textContent:sub})),btn('✏️',rename),btn('🗑',del,'red')))}
function home(){P=V=null;show('home','MyReels');const l=$('#plist');l.innerHTML=projects.length?'':'<p class="note">Make your first project.</p>';
  projects.forEach(p=>listItem(l,'📁',p.name,p.videos.length+' videos',()=>{P=p;projectView()},async()=>{const n=await ask('Project name',p.name);if(n){p.name=n;put(p);home()}},async()=>{if(await sure('Delete project "'+p.name+'" and all its videos?')){projects=projects.filter(x=>x!==p);remove(p.id);home()}}))}
function logoSize(){$('#wm').innerHTML='';$('#wm').append(stepper('Logo size',()=>P.wm,v=>{P.wm=v},{min:6,max:45}))}
function projectView(){record();if(P)put(P);V=null;show('proj',P.name);logoSize();$('#logost').textContent=P.logo?'✅ Logo added':'No logo';const l=$('#vlist');l.innerHTML='';
  P.videos.forEach(v=>listItem(l,'🎬',v.name,v.pages.length+' pages',()=>openVideo(v),async()=>{const n=await ask('Video name',v.name);if(n){v.name=n;put(P);projectView()}},async()=>{if(await sure('Delete "'+v.name+'"?')){P.videos=P.videos.filter(x=>x!==v);put(P);projectView()}}))}
function openVideo(v){V=v;pi=0;sel=selClip=null;t=0;scrub=false;tab='solve';hist=[clone(v)];hi=0;histButtons();show('edit',v.name);refresh()}
$('#back').onclick=()=>{if(recorder)return stop();V?projectView():home()};
window.onBack=()=>{if(modal.cancel){modal.cancel();return true}if(active()){document.activeElement.blur();return true}if(!$('#back').classList.contains('hide')){$('#back').click();return true}return false};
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
