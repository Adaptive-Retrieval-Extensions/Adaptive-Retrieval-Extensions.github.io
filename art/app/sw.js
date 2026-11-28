const CACHE='art-viewer-1.0.0';
const ASSETS=['viewer.html','viewer.js','style.css','web-codecs.js','manifest.webmanifest','lib/core.js','lib/cm.js','lib/xf.js','lib/bloom.js','lib/util.js','vendor/brotli_wasm.js','vendor/brotli_wasm_bg.wasm','brand/mark-white.svg','brand/favicon.svg','brand/icon-192.png','brand/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET')e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});
