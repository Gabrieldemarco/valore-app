const fs = require('fs');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Find the end of the legitimate activate handler
// The legitimate one ends with "clients.claim})())});"
const marker = "clients.claim})())});";
const idx = content.lastIndexOf(marker);
if (idx > -1) {
    content = content.substring(0, idx + marker.length);
} else {
    console.log('Marker not found, using fallback');
    // Remove everything after the last occurrence of a complete statement
    const lastActivate = content.lastIndexOf("self.addEventListener(`activate`");
    if (lastActivate > -1) {
        // Find the matching closing of this handler
        content = content.substring(0, lastActivate);
    }
}

// Append clean, syntax-correct cache-clearing code
const extra = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;

content += extra;

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
