import {xfEncode,xfDecode} from './xf.js';
import {buildBloom,bloomMayContain} from './bloom.js';
import {crc32,put,get,toHex,cat,countNl} from './util.js';

export {crc32,toHex};
export {requiredLiteral} from './bloom.js';
export const KIND={RAW:0,BROTLI:1,CM:2,REF:3};
const MAGIC=[0x41,0x52,0x54,0x31],HDR=8,FTR=28,HASH=16;
const te=new TextEncoder(),td=new TextDecoder();

export class ArtError extends Error{constructor(m){super(m);this.name='ArtError'}}

async function unstreams(codecs,kind,u){
  const o={p:0},n=get(u,o),meta=[];
  for(let i=0;i<n;i++)meta.push([get(u,o),get(u,o)]);
  let p=o.p;const out=[];
  for(const[rl,cl]of meta){const part=u.subarray(p,p+cl);p+=cl;out.push(cl===rl?part:await codecs.decode(kind,part,rl))}
  return out;
}

export class ArtWriter{
  #q=[];#parts=[];#plen=0;#started;
  constructor(o){
    this.codecs=o.codecs;this.sink=o.sink;this.kind=o.kind??KIND.BROTLI;this.level=o.level??9;
    this.blockSize=o.blockSize??1<<20;this.jobs=o.jobs??4;this.index=o.index??true;
    if(this.blockSize&(this.blockSize-1))throw new ArtError('block size must be a power of two');
    this.entries=o.entries??[];this.pos=o.pos??0;this.seen=o.seen??new Map();this.meta=o.meta??{};
    this.#started=!!o.entries;this.total=0;
  }
  async #emit(u){await this.sink(u);this.pos+=u.length}
  async #start(){
    if(this.#started)return;this.#started=true;
    await this.#emit(Uint8Array.from([...MAGIC,0,Math.log2(this.blockSize),0,0]));
  }
  async write(u){
    await this.#start();
    this.#parts.push(u.slice());this.#plen+=u.length;
    if(this.#plen>=this.blockSize)await this.#drain(false);
  }
  async #drain(final){
    let buf=cat(this.#parts);this.#parts=[];
    while(buf.length>=this.blockSize||(final&&buf.length)){
      let cut=Math.min(buf.length,this.blockSize);
      if(cut===this.blockSize){const nl=buf.lastIndexOf(10,cut-1);if(nl>=cut>>1)cut=nl+1}
      await this.#flush(buf.subarray(0,cut));buf=buf.subarray(cut);
    }
    this.#parts=buf.length?[buf]:[];this.#plen=buf.length;
  }
  async #flush(raw){
    this.total+=raw.length;
    const hash=(await this.codecs.sha256(raw)).slice(0,HASH),key=toHex(hash),nl=countNl(raw),ends=raw[raw.length-1]===10?1:0,ref=this.seen.get(key);
    if(ref!==undefined){this.entries.push({kind:KIND.REF,xf:0,ends,rawLen:raw.length,nl,ref});return}
    const e={kind:KIND.RAW,xf:0,ends,rawLen:raw.length,nl,hash,compLen:0,bloomLen:0};
    this.seen.set(key,this.entries.length);this.entries.push(e);
    const bloom=this.index?buildBloom(raw):new Uint8Array(0),kind=this.kind,level=this.level;
    this.#q.push((async()=>({e,bloom,...await this.#encodeBlock(raw,kind,level)}))());
    if(this.#q.length>=this.jobs)await this.#commit();
  }
  async #streams(kind,st,level){
    const head=[],body=[];put(head,st.length);
    for(const s of st){let c=await this.codecs.encode(kind,s,level);if(c.length>=s.length)c=s;put(head,s.length);put(head,c.length);body.push(c)}
    return cat([Uint8Array.from(head),...body]);
  }
  async #encodeBlock(raw,kind,level){
    if(kind===KIND.RAW)return{c:raw,k:KIND.RAW,xf:0};
    const st=xfEncode(raw);let plain=null,x=null;
    if(kind===KIND.CM&&st){
      const a=(await this.codecs.encode(KIND.BROTLI,raw,5)).length,b=(await this.#streams(KIND.BROTLI,st,5)).length;
      if(b<a)x=await this.#streams(kind,st,level);else plain=await this.codecs.encode(kind,raw,level);
    }else{
      plain=await this.codecs.encode(kind,raw,level);
      if(st)x=await this.#streams(kind,st,level);
    }
    let c=plain,xf=0;
    if(x&&(!plain||x.length<plain.length)){c=x;xf=1}
    if(c.length>=raw.length)return{c:raw,k:KIND.RAW,xf:0};
    return{c,k:kind,xf};
  }
  async #commit(){
    const{e,bloom,c,k,xf}=await this.#q.shift();
    e.kind=k;e.xf=xf;e.compLen=c.length;e.bloomLen=bloom.length;
    await this.#emit(c);if(bloom.length)await this.#emit(bloom);
  }
  async finish(meta={}){
    await this.#start();await this.#drain(true);
    while(this.#q.length)await this.#commit();
    const a=[1];put(a,this.entries.length);
    for(const e of this.entries){
      a.push(e.kind|e.xf<<2|e.ends<<3);put(a,e.rawLen);put(a,e.nl);
      if(e.kind===KIND.REF)put(a,e.ref);else{put(a,e.compLen);put(a,e.bloomLen);for(const b of e.hash)a.push(b)}
    }
    const m=te.encode(JSON.stringify({...this.meta,...meta}));put(a,m.length);
    const raw=cat([Uint8Array.from(a),m]);
    let st=await this.codecs.encode(KIND.BROTLI,raw,11),ic=KIND.BROTLI;
    if(st.length>=raw.length){st=raw;ic=KIND.RAW}
    const off=this.pos;await this.#emit(st);
    const f=new Uint8Array(FTR),dv=new DataView(f.buffer);
    dv.setUint32(0,Math.floor(off/2**32));dv.setUint32(4,off%2**32);dv.setUint32(8,st.length);dv.setUint32(12,raw.length);
    f[16]=ic;dv.setUint32(20,crc32(st));f.set(MAGIC,24);
    await this.#emit(f);
    return{size:this.pos,rawSize:this.total,blocks:this.entries.length};
  }
}

export class ArtReader{
  #cache=new Map();
  static async open(readAt,size,codecs){
    if(size<HDR+FTR)throw new ArtError('not an ART file');
    const h=await readAt(0,HDR),f=await readAt(size-FTR,FTR);
    if(!MAGIC.every((b,i)=>h[i]===b&&f[24+i]===b))throw new ArtError('not an ART file');
    const dv=new DataView(f.buffer,f.byteOffset,FTR),off=dv.getUint32(0)*2**32+dv.getUint32(4),len=dv.getUint32(8),rawLen=dv.getUint32(12),codec=f[16];
    const st=await readAt(off,len);
    if(crc32(st)!==dv.getUint32(20))throw new ArtError('index is corrupt');
    const r=new ArtReader();r.readAt=readAt;r.codecs=codecs;r.indexOffset=off;r.fileSize=size;r.blockSize=2**h[5];
    r.#parse(codec===KIND.RAW?st:await codecs.decode(codec,st,rawLen));
    return r;
  }
  #parse(u){
    const o={p:0};if(u[o.p++]!==1)throw new ArtError('unsupported index version');
    const n=get(u,o);let pos=HDR;
    this.entries=[];this.rawStart=[0];this.nlStart=[0];
    for(let i=0;i<n;i++){
      const b=u[o.p++],e={kind:b&3,xf:(b>>2)&1,ends:(b>>3)&1,rawLen:get(u,o),nl:get(u,o)};
      if(e.kind===KIND.REF)e.ref=get(u,o);
      else{e.compLen=get(u,o);e.bloomLen=get(u,o);e.hash=u.slice(o.p,o.p+HASH);o.p+=HASH;e.off=pos;pos+=e.compLen+e.bloomLen}
      this.entries.push(e);this.rawStart.push(this.rawStart[i]+e.rawLen);this.nlStart.push(this.nlStart[i]+e.nl);
    }
    const ml=get(u,o);this.meta=JSON.parse(td.decode(u.subarray(o.p,o.p+ml)));
    this.size=this.rawStart[n];
  }
  get blocks(){return this.entries.length}
  async block(i){
    let e=this.entries[i];if(!e)throw new ArtError('block out of range');
    if(e.kind===KIND.REF)e=this.entries[e.ref];
    const hit=this.#cache.get(e);if(hit)return hit;
    const pay=await this.readAt(e.off,e.compLen);
    let raw;
    if(e.kind===KIND.RAW)raw=pay;
    else if(e.xf)raw=xfDecode(await unstreams(this.codecs,e.kind,pay),e.rawLen);
    else raw=await this.codecs.decode(e.kind,pay,e.rawLen);
    const h=(await this.codecs.sha256(raw)).subarray(0,HASH);
    if(raw.length!==e.rawLen||!h.every((b,j)=>b===e.hash[j]))throw new ArtError(`block ${i} failed integrity check`);
    if(this.#cache.size>=8)this.#cache.delete(this.#cache.keys().next().value);
    this.#cache.set(e,raw);return raw;
  }
  async bloom(i){
    let e=this.entries[i];if(e.kind===KIND.REF)e=this.entries[e.ref];
    return e.bloomLen?this.readAt(e.off+e.compLen,e.bloomLen):null;
  }
  #at(a,x){let lo=0,hi=this.entries.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(a[m]<=x)lo=m;else hi=m-1}return lo}
  async*range(start=0,end=this.size){
    end=Math.min(end,this.size);if(start>=end)return;
    for(let i=this.#at(this.rawStart,start);i<this.entries.length&&this.rawStart[i]<end;i++){
      const b=await this.block(i),s=Math.max(start-this.rawStart[i],0),e=Math.min(end-this.rawStart[i],b.length);
      yield b.subarray(s,e);
    }
  }
  async lineCount(){
    if(!this.size)return 0;
    const n=this.nlStart[this.entries.length];
    return this.entries[this.entries.length-1].ends?n:n+1;
  }
  async lineOffset(k){
    if(k<=0)return 0;
    const tot=this.nlStart[this.entries.length];if(k-1>=tot)return this.size;
    let lo=0,hi=this.entries.length-1;
    while(lo<hi){const m=(lo+hi)>>1;if(this.nlStart[m+1]>k-1)hi=m;else lo=m+1}
    const b=await this.block(lo),c0=k-1-this.nlStart[lo];let p=-1;
    for(let c=0;c<=c0;c++)p=b.indexOf(10,p+1);
    return this.rawStart[lo]+p+1;
  }
  async*lines(from,to){yield*this.range(await this.lineOffset(from),await this.lineOffset(to))}
  async*grep(re,{max=Infinity,literal=null}={}){
    const dec=new TextDecoder();let carry='',ln=0,found=0;
    for(let i=0;i<this.entries.length;i++){
      if(literal&&!carry&&this.entries[i].ends&&!bloomMayContain(await this.bloom(i),literal)){ln=this.nlStart[i+1];continue}
      const parts=(carry+dec.decode(await this.block(i),{stream:true})).split('\n');carry=parts.pop();
      for(const text of parts){ln++;if(re.test(text)){yield{line:ln,text};if(++found>=max)return}}
    }
    carry+=dec.decode();
    if(carry){ln++;if(re.test(carry))yield{line:ln,text:carry}}
  }
  async verify(){for(let i=0;i<this.entries.length;i++)await this.block(i);return this.entries.length}
  stats(){
    const u=this.entries.filter(e=>e.kind!==KIND.REF);
    return{size:this.size,fileSize:this.fileSize,factor:this.fileSize?this.size/this.fileSize:1,blocks:this.entries.length,uniqueBlocks:u.length,
      dedupBlocks:this.entries.length-u.length,searchIndexBytes:u.reduce((s,e)=>s+e.bloomLen,0),newlines:this.nlStart[this.entries.length],blockSize:this.blockSize,meta:this.meta};
  }
}
