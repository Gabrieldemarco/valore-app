const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Truncate using ;; fallback
const origActivateIdx = content.indexOf("self.addEventListener(`activate`");
if (origActivateIdx > -1) {
    const nextPart = content.substring(origActivateIdx);
    const endIdx2 = nextPart.indexOf(';;');
    if (endIdx2 > -1) {
        content = content.substring(0, origActivateIdx + endIdx2);
    }
}

// Append clean handlers
const cleanHandlers = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim())))});`;
content = content + cleanHandlers;

// Check just the original part (before appened code)
const origPart = content.substring(0, content.length - cleanHandlers.length);
console.log('Original part length:', origPart.length);
console.log('Last 300 chars of original:', JSON.stringify(origPart.slice(-300)));

try {
    acorn.parse(origPart, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Original part: syntax OK');
} catch(e) {
    console.log('Original part syntax error at position', e.pos);
    const start = Math.max(0, e.pos - 100);
    const end = Math.min(origPart.length, e.pos + 100);
    console.log('Context:', JSON.stringify(origPart.substring(start, end)));
}
