const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Validate original first
console.log('Original length:', content.length);
try {
    acorn.parse(content, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Original syntax: OK');
} catch(e) {
    console.log('Original syntax error:', e.message, 'at', e.pos);
}

// Append cache-clearing handlers
// The original SW already has workbox handlers for install/activate.
// We add additional handlers that force clear ALL caches and claim clients.
const extra = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim())))});`;

content = content + extra;

// Validate full file
try {
    acorn.parse(content, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Full syntax: OK');
} catch(e) {
    console.log('Full syntax error:', e.message, 'at', e.pos);
}

fs.writeFileSync(swPath, content);
console.log('New size:', content.length);
