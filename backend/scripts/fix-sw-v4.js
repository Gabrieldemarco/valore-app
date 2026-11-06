const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// The original workbox SW ends with an activate handler that uses backticks and has an IIFE pattern
// Find the LAST occurrence of the original activate handler ending
// Original pattern: clients.claim()})())}); or with backticks
// Let's search for "self.addEventListener(`activate`" (with backticks) to find the original
const origActivateIdx = content.indexOf("self.addEventListener(`activate`");
console.log('Found original activate handler at:', origActivateIdx);

if (origActivateIdx > -1) {
    // Find the end of this handler - it ends with "})())})" followed by ";"
    // The pattern is: ...clients.claim()})())});
    const searchStart = origActivateIdx;
    const endMarker = "})())});";
    const endIdx = content.indexOf(endMarker, searchStart);
    if (endIdx > -1) {
        console.log('Found end marker at:', endIdx);
        content = content.substring(0, endIdx + endMarker.length);
        console.log('Truncated content length:', content.length);
    } else {
        console.log('End marker not found after activate handler');
        // Try to find the end by looking for the next double semicolon
        const nextPart = content.substring(origActivateIdx);
        const endIdx2 = nextPart.indexOf(';;');
        if (endIdx2 > -1) {
            content = content.substring(0, origActivateIdx + endIdx2);
            console.log('Used ;; fallback, truncated at:', origActivateIdx + endIdx2);
        }
    }
} else {
    console.log('Could not find original activate handler with backticks');
}

// Now append clean cache-clearing handlers
const cleanHandlers = `self.addEventListener('install',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))));self.skipWaiting()});self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim())))});`;

content = content + cleanHandlers;

// Validate
try {
    acorn.parse(content, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Full sw.js: syntax OK');
} catch(e) {
    console.log('Full sw.js syntax error at position', e.pos);
    console.log('Error:', e.message);
    const start = Math.max(0, e.pos - 100);
    const end = Math.min(content.length, e.pos + 100);
    console.log('Context:', JSON.stringify(content.substring(start, end)));
}

fs.writeFileSync(swPath, content);
console.log('Fixed sw.js. New size:', content.length);
