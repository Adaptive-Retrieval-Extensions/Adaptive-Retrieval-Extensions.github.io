const CT=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
export function crc32(u){let c=0xffffffff;for(let i=0;i<u.length;i++)c=CT[(c^u[i])&255]^(c>>>8);return(c^0xffffffff)>>>0}
export const put=(a,n)=>{while(n>127){a.push(n%128+128);n=Math.floor(n/128)}a.push(n)};
export const get=(u,o)=>{let n=0,m=1,b;do{b=u[o.p++];n+=(b&127)*m;m*=128}while(b>127);return n};
export const toHex=u=>Array.from(u,b=>b.toString(16).padStart(2,'0')).join('');
export const cat=l=>{let n=0;for(const x of l)n+=x.length;const o=new Uint8Array(n);let p=0;for(const x of l){o.set(x,p);p+=x.length}return o};
export const countNl=u=>{let n=0,i=-1;while((i=u.indexOf(10,i+1))!==-1)n++;return n};
