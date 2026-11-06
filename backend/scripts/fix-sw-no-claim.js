const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Remove all previously appended cache-clearing code
// Find where the original SW ends (at the original activate handler with clients.claim)
// The original ends with: self.clients.claim()})())})
const origEnd = "self.clients.claim()})())})";
const idx = content.indexOf(origEnd);
if (idx > -1) {
    content = content.substring(0, idx + origEnd.length);
    console.log('Truncated to original SW at position', idx + origEnd.length);
} else {
    console.log('Could not find original end marker');
    // Try alternative
    const altEnd = "self.clients.claim()})())});";
    const idx2 = content.indexOf(altEnd);
    if (idx2 > -1) {
        content = content.substring(0, idx2 + altEnd.length);
        console.log('Truncated using alt marker');
    }
}

// Append cache-clearing handlers WITHOUT clients.claim() 
// The original workbox activate handler already calls self.clients.claim()
// We only need to force-delete all caches on install and activate
const extra = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))))});`;

content = content + extra;

// Validate
try {
    acorn.parse(content, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Full sw.js: syntax OK');
} catch(e) {
    console.log('Full sw.js syntax error:', e.message, 'at position', e.pos);
}

fs.writeFileSync(swPath, content);
console.log('New size:', content.length);
console.log('New size:', content.length);
