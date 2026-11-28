const lower=b=>b>=65&&b<=90?b+32:b;
const h1=k=>Math.imul(k,0x9E3779B1)>>>0;
const h2=k=>(Math.imul(k,0x85EBCA6B)^0x27D4EB2F)|1;

const pos=(a,i,b,m)=>((a+Math.imul(i,b))>>>0)%m;
function add(bl,m,k){const a=h1(k),b=h2(k);for(let i=0;i<3;i++){const p=pos(a,i,b,m);bl[p>>3]|=1<<(p&7)}}
function has(bl,m,k){const a=h1(k),b=h2(k);for(let i=0;i<3;i++){const p=pos(a,i,b,m);if(!(bl[p>>3]&(1<<(p&7))))return false}return true}

export function buildBloom(raw){
  const n=raw.length;if(n<3)return new Uint8Array(0);
  const seen=new Uint8Array(1<<21);let uniq=0,a=lower(raw[0]),b=lower(raw[1]);
  for(let i=2;i<n;i++){
    const c=lower(raw[i]),k=(a<<16)|(b<<8)|c;a=b;b=c;
    if(!(seen[k>>3]&(1<<(k&7)))){seen[k>>3]|=1<<(k&7);uniq++}
  }
  const nbits=Math.min(Math.max(Math.ceil(uniq*5/8)*8,512),1<<18),bl=new Uint8Array(nbits>>3),m=nbits;
  for(let j=0;j<seen.length;j++){const s=seen[j];if(s)for(let q=0;q<8;q++)if(s&(1<<q))add(bl,m,(j<<3)|q)}
  return bl;
}

export function bloomMayContain(bl,lit){
  if(!bl||!bl.length||lit.length<3)return true;
  const m=bl.length*8;
  for(let i=0;i+2<lit.length;i++)if(!has(bl,m,(lit[i]<<16)|(lit[i+1]<<8)|lit[i+2]))return false;
  return true;
}

export function requiredLiteral(pattern,{fixed=false,ignoreCase=false}={}){
  let s;
  if(fixed)s=pattern;
  else{
    if(/[|(]/.test(pattern))return null;
    let best='',cur='';
    const flush=()=>{if(cur.length>best.length)best=cur;cur=''};
    for(let i=0;i<pattern.length;i++){
      const c=pattern[i];
      if(c==='\\'){flush();i++}
      else if(c==='['){flush();i++;while(i<pattern.length&&pattern[i]!==']'){if(pattern[i]==='\\')i++;i++}}
      else if(c==='*'||c==='?'){cur=cur.slice(0,-1);flush()}
      else if(c==='{'){cur=cur.slice(0,-1);flush();while(i<pattern.length&&pattern[i]!=='}')i++}
      else if('^$.+'.includes(c))flush();
      else cur+=c;
    }
    flush();s=best;
  }
  const bytes=new TextEncoder().encode(s);
  if(ignoreCase&&bytes.some(b=>b>127))return null;
  const lit=bytes.map(lower);
  return lit.length>=3?lit:null;
}
