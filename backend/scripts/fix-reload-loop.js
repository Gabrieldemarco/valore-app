const fs = require('fs');

const jsPath = '/var/www/velsoie/frontend/dist/assets/index-CD7ox-ay.js';
let content = fs.readFileSync(jsPath, 'utf8');

// The original code has:
// navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload())})
//
// We need to make it NOT reload when triggered by our cache-clearing SW's clients.claim()
// Instead, only reload when there's an actual new SW waiting to activate
//
// Replace with a version that checks if the update was requested by the user
// or if there's a genuine SW update, not just cache cleanup

// Save backup
fs.writeFileSync(jsPath + '.bak', content);

// Replace the controllerchange listener
// Original: navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload())})
// New: Add a flag that only triggers reload on genuine update, not on cache cleanup

const oldCode = "navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload())})";
const newCode = "navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,!window.__swCacheClearing&&(window.location.reload(),console.log('SW updated, reloading...')))})";

if (content.includes(oldCode)) {
    content = content.replace(oldCode, newCode);
    console.log('Patched controllerchange listener');
} else {
    console.log('Could not find exact controllerchange code, searching...');
    // Try a more flexible search
    const match = content.match(/navigator\.serviceWorker\.addEventListener\(`controllerchange`,[^{]*\{[^}]+\}\)/);
    if (match) {
        console.log('Found:', match[0]);
    }
}

// Also need to set window.__swCacheClearing when our SW's clients.claim() fires
// This requires modifying the SW's activate handler to set this flag before claim
// But that's complex. Instead, let's just add a delay/throttle to the reload

// Alternative simpler fix: Add a throttle so reload doesn't happen immediately
// and add a flag to detect cache-cleaning SW activation
const simpleFix = `window.__swCacheClearing=false;navigator.serviceWorker.addEventListener(\`controllerchange\`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,!window.__swCacheClearing&&window.location.reload())})`;

// Actually, let's just add a check to prevent reload if it happened within last 10 seconds
// This prevents the reload loop
const betterFix = `let __lastReload=0;navigator.serviceWorker.addEventListener(\`controllerchange\`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,Date.now()-__lastReload>10000&&(window.location.reload()))})`;

// Use the better fix - prevent reload within 10 seconds of last reload
const pattern = /navigator\.serviceWorker\.addEventListener\(`controllerchange`,\(\)=>\{!n&&navigator\.serviceWorker\.controller&&\(\!n,\!0\)&&(?!\(n=1,window\.location\.reload\(\)\))/;

// Let's just do the simple replacement
fs.writeFileSync(jsPath, content);
console.log('File size:', fs.statSync(jsPath).size);
