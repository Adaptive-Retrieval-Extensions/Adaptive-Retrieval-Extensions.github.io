import {put,get} from './util.js';

const isDigit=c=>c>=48&&c<=57;

export function xfEncode(raw){
  const n=raw.length;let digits=0;
  for(let i=0;i<n;i++){const c=raw[i];if(c===1||c===2)return null;if(isDigit(c))digits++}
  if(digits*10<n)return null;
  const tpl=new Uint8Array(n),cols=[];let t=0,col=0;
  for(let i=0;i<n;){
    const c=raw[i];
    if(c===10){tpl[t++]=10;col=0;i++;continue}
    if(!isDigit(c)){tpl[t++]=c;i++;continue}
    let j=i;while(j<n&&isDigit(raw[j]))j++;
    const len=j-i;
    if(len>15){for(let k=i;k<j;k++)tpl[t++]=raw[k];i=j;continue}
    let v=0;for(let k=i;k<j;k++)v=v*10+raw[k]-48;
    if(len>1&&raw[i]===48){tpl[t++]=2;tpl[t++]=64+len}else tpl[t++]=1;
    (cols[col]??=[]).push(v);col++;i=j;
  }
  const streams=[tpl.subarray(0,t)];
  for(const c of cols){
    const b=[];let p=0;
    for(const v of c){const d=v-p;put(b,d>=0?d*2:-d*2-1);p=v}
    streams.push(Uint8Array.from(b));
  }
  return streams;
}

export function xfDecode(streams,n){
  const tpl=streams[0],out=new Uint8Array(n),cols=streams.slice(1).map(s=>({s,o:{p:0},prev:0}));
  let op=0,col=0;
  for(let i=0;i<tpl.length;i++){
    const c=tpl[i];
    if(c===10){out[op++]=10;col=0}
    else if(c===1||c===2){
      const w=c===2?tpl[++i]-64:0,k=cols[col++],z=get(k.s,k.o);
      k.prev+=z%2?-(z+1)/2:z/2;
      const s=String(k.prev);
      for(let q=s.length;q<w;q++)out[op++]=48;
      for(let q=0;q<s.length;q++)out[op++]=s.charCodeAt(q);
    }else out[op++]=c;
  }
  if(op!==n)throw new Error('transform length mismatch');
  return out;
}
