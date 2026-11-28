import init,{compress,decompress} from './vendor/brotli_wasm.js';
import {cmEncode,cmDecode} from './lib/cm.js';

let ready;

export async function webCodecs(wasm){
  ready??=init(wasm);await ready;
  return{
    async encode(kind,u,level=9){return kind===1?compress(u,{quality:level}):cmEncode(u)},
    async decode(kind,u,n){return kind===1?decompress(u):cmDecode(u,n)},
    async sha256(u){return new Uint8Array(await crypto.subtle.digest('SHA-256',u))}
  };
}
