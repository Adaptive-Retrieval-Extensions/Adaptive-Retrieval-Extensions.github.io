const T=[1,2,3,6,10,16,27,45,73,120,194,310,488,747,1101,1546,2047,2549,2994,3348,3607,3785,3901,3975,4022,4050,4068,4079,4085,4089,4092,4093,4094];
function squash(d){if(d>2047)return 4095;if(d<-2047)return 0;const w=d&127,i=(d>>7)+16;return(T[i]*(128-w)+T[i+1]*w+64)>>7}
const ST=new Int16Array(4096);
{let p=0;for(let x=-2047;x<=2047;x++){const v=squash(x);for(let i=p;i<=v;i++)ST[i]=x;p=v+1}for(let i=p;i<4096;i++)ST[i]=2047}
const MK=[0,0xff,0xffff,0xffffff,-1];

function model(n){
  const N=6,t=[new Uint16Array(256)];
  for(let k=1;k<5;k++)t.push(new Uint16Array(1<<22));
  t.forEach(a=>a.fill(32768));
  const w=new Int32Array(N*512).fill(1<<14),h=new Int32Array(5),ix=new Int32Array(5),st=new Int32Array(N);
  const buf=new Uint8Array(n+8),mh=new Int32Array(1<<20),mc=new Uint16Array(32).fill(52000);
  let c0=1,c4=0,pr=2048,bc=0,bp=0,mp=0,ml=0,ma=0,eb=0,wo=0;
  return{
    p(){
      ix[0]=c0;const m=Math.imul(c0,0x2F0B4A27);
      for(let k=1;k<5;k++)ix[k]=Math.imul(h[k]^m,0x9E3779B1)>>>10;
      ma=0;st[5]=0;
      if(ml>0){const e=buf[mp];if(((e|256)>>(8-bc))===c0){ma=1;eb=(e>>(7-bc))&1;const s=ST[mc[ml>31?31:ml]>>4];st[5]=eb?s:-s}}
      wo=(c0+(ma?256:0))*N;let d=0;
      for(let k=0;k<5;k++){const s=ST[t[k][ix[k]]>>4];st[k]=s;d+=w[wo+k]*s}
      d+=w[wo+5]*st[5];pr=squash(d>>16);
      return pr<1?1:pr>4094?4094:pr;
    },
    u(y){
      const e=((y<<12)-pr)*6,tg=y?65535:0;
      for(let k=0;k<N;k++)w[wo+k]+=(st[k]*e+0x8000)>>16;
      for(let k=0;k<5;k++){const a=t[k],v=a[ix[k]];a[ix[k]]=v+((tg-v)>>4)}
      if(ma){const l=ml>31?31:ml,v=mc[l];mc[l]=y===eb?v+((65535-v)>>5):v-(v>>5)}
      c0=c0<<1|y;bc++;
      if(bc===8){
        const c=c0&255;c0=1;bc=0;c4=(c4<<8)|c;buf[bp++]=c;
        for(let k=1;k<5;k++)h[k]=Math.imul((c4&MK[k])+k,0x2545F491+2*k);
        if(ml>0&&buf[mp]===c){ml++;mp++}else ml=0;
        if(bp>=5){
          const hs=(Math.imul(c4,0x2F0B4A27)^Math.imul(buf[bp-5],0x9E3779B1))>>>12;
          if(ml===0){const cd=mh[hs];if(cd>0){let l=0;while(l<32&&cd-1-l>=0&&buf[cd-1-l]===buf[bp-1-l])l++;if(l>=5){ml=l;mp=cd}}}
          mh[hs]=bp;
        }
      }
    }
  };
}

export function cmEncode(src){
  const m=model(src.length),out=new Uint8Array(src.length+(src.length>>3)+1024);
  let x1=0,x2=0xffffffff,n=0;
  for(let i=0;i<src.length;i++){
    const c=src[i];
    for(let b=7;b>=0;b--){
      const y=(c>>b)&1,xm=x1+((x2-x1)>>>12)*m.p();
      if(y)x2=xm;else x1=xm+1;
      m.u(y);
      while(((x1^x2)&0xff000000)===0){out[n++]=x2>>>24;x1=(x1<<8)>>>0;x2=((x2<<8)|255)>>>0}
    }
  }
  for(let k=0;k<4;k++){out[n++]=x1>>>24;x1=(x1<<8)>>>0}
  if(n>out.length)throw new Error('cm: output overflow');
  return out.slice(0,n);
}

export function cmDecode(inp,len){
  const m=model(len),out=new Uint8Array(len);
  let x1=0,x2=0xffffffff,pos=4,x=((inp[0]<<24)|(inp[1]<<16)|(inp[2]<<8)|inp[3])>>>0;
  for(let i=0;i<len;i++){
    let c=0;
    for(let b=0;b<8;b++){
      const xm=x1+((x2-x1)>>>12)*m.p(),y=x<=xm?1:0;
      if(y)x2=xm;else x1=xm+1;
      m.u(y);c=c<<1|y;
      while(((x1^x2)&0xff000000)===0){x1=(x1<<8)>>>0;x2=((x2<<8)|255)>>>0;x=((x<<8)|(pos<inp.length?inp[pos++]:0))>>>0}
    }
    out[i]=c;
  }
  return out;
}
