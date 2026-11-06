const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

console.log('=== FIX 1: SW.js - Remove appended cache-clearing code ===');
const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let swContent = fs.readFileSync(swPath, 'utf8');

// The original workbox SW already has cache-clearing in its activate handler
// Our appended code is creating duplicate install/activate handlers that cause
// controllerchange to fire repeatedly, creating a reload loop.
// Remove everything after the original activate handler

const origEndMarker = "self.clients.claim()})())})";
let idx = swContent.indexOf(origEndMarker);
if (idx > -1) {
    swContent = swContent.substring(0, idx + origEndMarker.length);
    console.log('Truncated SW at original end marker. New size:', swContent.length);
} else {
    // Try alternative marker
    const altMarker = "await self.clients.claim()})())})";
    idx = swContent.indexOf(altMarker);
    if (idx > -1) {
        swContent = swContent.substring(0, idx + altMarker.length);
        console.log('Truncated SW using alt marker. New size:', swContent.length);
    } else {
        console.log('ERROR: Could not find original end marker');
        process.exit(1);
    }
}

// Validate
try {
    acorn.parse(swContent, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('SW.js syntax: OK');
} catch(e) {
    console.log('SW.js syntax error:', e.message, 'at position', e.pos);
    process.exit(1);
}

fs.writeFileSync(swPath, swContent);

console.log('\n=== FIX 2: Frontend JS - Throttle controllerchange reload ===');
const jsPath = '/var/www/velsoie/frontend/dist/assets/index-CD7ox-ay.js';
let jsContent = fs.readFileSync(jsPath, 'utf8');

// Save backup
fs.writeFileSync(jsPath + '.bak', jsContent);

// The issue: controllerchange fires every time SW activates with clients.claim()
// This causes an immediate page reload, creating a reload loop.
// Fix: Add a throttle to prevent reload within 15 seconds

// Original pattern (from the deployed JS):
// let n=!1;navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload())})
//
// Replace with: add throttle to prevent reload loop
const oldPattern = "navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload()})";
const newPattern = "navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.__lastReload=window.__lastReload||0,Date.now()-window.__lastReload>15000&&(window.__lastReload=Date.now(),window.location.reload()))})";

if (jsContent.includes(oldPattern)) {
    jsContent = jsContent.replace(oldPattern, newPattern);
    console.log('Patched controllerchange with throttle');
} else {
    console.log('Pattern not found, trying regex...');
    const re = /navigator\.serviceWorker\.addEventListener\(`controllerchange`,\(\)=>\{!n&&navigator\.serviceWorker\.controller&&\(\!n,\!0\)&&\(n=1,window\.location\.reload\(\)\)\}\)/;
    // Try a more flexible approach
    const idx = jsContent.indexOf("controllerchange");
    if (idx > -1) {
        const context = jsContent.substring(idx - 80, idx + 150);
        console.log('Context around controllerchange:', context);
    }
}

fs.writeFileSync(jsPath, jsContent);
console.log('New JS size:', jsContent.length);
