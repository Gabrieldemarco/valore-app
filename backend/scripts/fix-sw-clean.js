const fs = require('fs');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Find the last occurrence of the legitimate activate handler
const legitActivate = content.indexOf('})())});');
if (legitActivate > -1) {
    // Keep only up to and including the legitimate activate handler
    content = content.substring(0, legitActivate + 7);
}

// Append clean cache-clearing handlers
content += `;self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
