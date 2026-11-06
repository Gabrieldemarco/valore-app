const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';

// Correct cache-clearing handlers with balanced parens
const cleanHandlers = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim())))});`;

// First validate the appended code alone
try {
    acorn.parse(cleanHandlers, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Appended handlers: syntax OK');
} catch(e) {
    console.log('Appended handlers syntax error:', e.message);
    process.exit(1);
}

// Read the original sw.js (before any modifications)
// We need to restore the original and re-append
// Let's read the current file and find the point where the original ends
let content = fs.readFileSync(swPath, 'utf8');

// The original workbox SW ends at the original activate handler:
// "...self.addEventListener(`activate`,e=>{e.waitUntil((async()=>{let e=await caches.keys();await Promise.all(e.filter(e=>e!==`navigations`&&e!==`api-cache`&&e!==`static-assets`).map(e=>caches.delete(e))),await self.clients.claim()})())});"
const origEndMarker = "self.clients.claim()})());";
const idx = content.lastIndexOf(origEndMarker);
if (idx > -1) {
    content = content.substring(0, idx + origEndMarker.length);
    console.log('Found original end marker, truncated there');
} else {
    console.log('Could not find original marker, need to find another way');
    // Try to find where the original SW ends by looking for the original activate handler
    // The original SW has: self.addEventListener(`install`,()=>{self.skipWaiting()})})
    // followed by: self.addEventListener(`activate`,e=>{e.waitUntil((async()=>{...})())})
    const origActivateMarker = "e=>e.waitUntil((async()=>{";
    const aidx = content.indexOf(origActivateMarker);
    if (aidx > -1) {
        // Find the end of this handler block
        // It ends with "})())})" 
        const endIdx = content.indexOf("})())});", aidx);
        if (endIdx > -1) {
            content = content.substring(0, endIdx + 8);
            console.log('Found original activate handler, truncated at', endIdx + 8);
        }
    }
}

// Remove any previously appended code (anything after the original SW)
// The original SW ends with the workbox activate handler, followed by potential broken code
const originalEnd = content.lastIndexOf("})())});");
if (originalEnd > -1) {
    // Keep everything up to and including this marker
    content = content.substring(0, originalEnd + 8);
}

// Append the clean handlers
content = content + cleanHandlers;

// Validate the full file
try {
    acorn.parse(content, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Full sw.js: syntax OK');
} catch(e) {
    console.log('Full sw.js syntax error at position', e.pos);
    console.log('Error:', e.message);
    const start = Math.max(0, e.pos - 50);
    const end = Math.min(content.length, e.pos + 50);
    console.log('Context:', JSON.stringify(content.substring(start, end)));
}

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
