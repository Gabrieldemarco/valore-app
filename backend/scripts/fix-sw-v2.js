const fs = require('fs');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Find the end of the legitimate activate handler
// The legitimate one ends with "})())});" which is the workbox activate handler
const marker = "})())});";
const idx = content.lastIndexOf(marker);
if (idx > -1) {
    // Keep everything up to and including the marker
    content = content.substring(0, idx + marker.length);
}

// Append clean cache-clearing code
const extra = `;self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;

content = content + extra;

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
