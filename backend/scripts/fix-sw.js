const fs = require('fs');
const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Remove the broken appended code
const lastActivateIndex = content.lastIndexOf('self.addEventListener');
if (lastActivateIndex > 0) {
    // Find the end of the existing activate handler (the one with caches.delete)
    const existingActivateEnd = content.indexOf('})())});', lastActivateIndex);
    if (existingActivateEnd > 0) {
        // Keep everything up to and including the legitimate activate handler
        content = content.substring(0, existingActivateEnd + 7);
    }
}

// Now append a clean cache-clearing handler
content += `;self.addEventListener('install', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))))); self.skipWaiting() });self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))).then(() => self.clients.claim())); });`;

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
