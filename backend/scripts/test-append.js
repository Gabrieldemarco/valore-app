const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

// Test the exact appended string to find the issue
const testCode = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});`;
try {
    acorn.parse(testCode, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('install handler: OK');
} catch(e) {
    console.log('install handler error:', e.message);
}

const testCode2 = `self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;
try {
    acorn.parse(testCode2, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('activate handler: OK');
} catch(e) {
    console.log('activate handler error:', e.message, 'at pos', e.pos);
}
