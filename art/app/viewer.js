import {ArtWriter,ArtReader,KIND,requiredLiteral} from './lib/core.js';
import {webCodecs} from './web-codecs.js';

const $=id=>document.getElementById(id);
const PAGE=400;
const human=n=>n>=2**30?(n/2**30).toFixed(2)+' GiB':n>=2**20?(n/2**20).toFixed(2)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
const dec=new TextDecoder();
let codecs,reader,file,first=1,last=0,total=0,busy=false,fname='';

const status=(t,err)=>{$('status').textContent=t;$('status').className=err?'err':''};
const progress=p=>$('bar').style.width=Math.min(100,p*100)+'%';
const download=(blob,name)=>{const a=Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)};

async function init(){codecs??=await webCodecs()}

async function openFile(f){
  try{
    await init();file=f;fname=f.name;
    if(/\.art$/i.test(f.name))return await show(async(o,l)=>new Uint8Array(await f.slice(o,o+l).arrayBuffer()),f.size,f.name);
    await createFrom(f);
  }catch(e){status(e.message,true)}
}

async function openUrl(url,name){
  await init();fname=name;
  const head=await fetch(url,{method:'HEAD'}),size=+head.headers.get('content-length');
  await show(async(o,l)=>new Uint8Array(await(await fetch(url,{headers:{range:`bytes=${o}-${o+l-1}`}})).arrayBuffer()),size,name);
  setInterval(()=>fetch('ping').catch(()=>{}),5000);
}

async function show(readAt,size,name){
  reader=await ArtReader.open(readAt,size,codecs);
  const s=reader.stats();total=await reader.lineCount();
  document.title=`${name} · ART`;$('name').textContent=name;
  $('meta').textContent=`${total.toLocaleString()} lines · ${human(s.size)} · stored in ${human(s.fileSize)}`;
  for(const id of['search','saveTxt','goto'])$(id).classList.remove('hidden');
  $('results').classList.add('hidden');$('go').max=total;
  await jump(1);status('Opened');progress(0);
}

function render(text,start,append){
  const doc=$('doc'),frag=document.createDocumentFragment();
  const rows=text.split('\n');if(rows[rows.length-1]==='')rows.pop();
  rows.forEach((t,i)=>{const d=document.createElement('div');d.className='l';d.dataset.n=start+i;d.textContent=t||' ';frag.append(d)});
  if(!append)doc.replaceChildren();
  doc.append(frag);return rows.length;
}

async function readPage(a,b){const parts=[];for await(const c of reader.lines(a-1,b))parts.push(c);return dec.decode(await new Blob(parts).arrayBuffer())}

async function jump(line,mark){
  busy=true;first=Math.max(1,line-20);
  const n=render(await readPage(first,first+PAGE-1),first,false);last=first+n-1;
  $('doc').scrollTop=0;
  const el=$('doc').querySelector(`[data-n="${line}"]`);
  if(el&&line>1){el.scrollIntoView({block:'center'});if(mark)el.classList.add('hit')}
  $('go').value=line;busy=false;
}

async function more(){
  if(busy||!reader||last>=total)return;busy=true;
  const n=render(await readPage(last+1,last+PAGE),last+1,true);last+=n;busy=false;
}

async function find(e){
  e.preventDefault();const q=$('q').value;if(!q||!reader)return;
  const fixed=!$('rx').checked,ic=$('ci').checked;let re;
  try{re=new RegExp(fixed?q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'):q,ic?'i':'')}catch{return status('Invalid pattern',true)}
  const panel=$('results');panel.replaceChildren();panel.classList.remove('hidden');status('Searching…');
  let n=0;const t0=performance.now();
  for await(const m of reader.grep(re,{max:500,literal:requiredLiteral(q,{fixed,ignoreCase:ic})})){
    n++;const d=document.createElement('div'),b=document.createElement('b');b.textContent=m.line;d.append(b,m.text.slice(0,300));d.onclick=()=>jump(m.line,true);panel.append(d);
  }
  if(!n)panel.textContent='No matches.';
  status(`${n}${n===500?'+':''} match${n===1?'':'es'} · ${Math.round(performance.now()-t0)} ms`);
}

async function createFrom(f){
  status('Creating .art…');progress(0);const parts=[];
  const w=new ArtWriter({codecs,sink:async u=>{parts.push(u)},kind:KIND.BROTLI,level:9,blockSize:1<<20,jobs:2});
  const rd=f.stream().getReader();let done=0;
  for(;;){const{value,done:end}=await rd.read();if(end)break;await w.write(value);done+=value.length;progress(done/f.size)}
  const r=await w.finish({name:f.name,created:new Date().toISOString()}),blob=new Blob(parts);
  download(blob,f.name.replace(/\.[^./\\]*$/,'')+'.art');progress(1);
  status(`Created ${human(r.size)} from ${human(f.size)} (${(f.size/Math.max(r.size,1)).toFixed(1)}× smaller)`);
}

async function saveText(){
  status('Preparing…');const parts=[];for await(const c of reader.range())parts.push(c);
  download(new Blob(parts),reader.meta.name&&!/\.art$/i.test(reader.meta.name)?reader.meta.name:fname.replace(/\.art$/i,'.txt'));status('Saved');
}

const pick=$('file'),drop=$('drop');
$('openBtn').onclick=()=>{pick.accept='.art';pick.click()};
$('newBtn').onclick=()=>{pick.accept='';pick.click()};
drop.onclick=()=>{pick.accept='';pick.click()};
pick.onchange=()=>{if(pick.files[0])openFile(pick.files[0]);pick.value=''};
addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('on')});
addEventListener('dragleave',()=>drop.classList.remove('on'));
addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('on');if(e.dataTransfer.files[0])openFile(e.dataTransfer.files[0])});
$('search').onsubmit=find;$('saveTxt').onclick=saveText;
$('go').onchange=()=>jump(Math.min(Math.max(1,+$('go').value||1),total),true);
$('doc').addEventListener('scroll',()=>{const d=$('doc');if(d.scrollTop+d.clientHeight>d.scrollHeight-600)more()});

const params=new URLSearchParams(location.search);
if(params.get('src'))openUrl(params.get('src'),params.get('name')||'file.art').catch(e=>status(e.message,true));
else{
  if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
  if('launchQueue'in window)launchQueue.setConsumer(async p=>{if(p.files.length)openFile(await p.files[0].getFile())});
}
