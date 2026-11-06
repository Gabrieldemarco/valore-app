const fs = require('fs');

const jsPath = '/var/www/velsoie/frontend/dist/assets/index-CD7ox-ay.js';
let jsContent = fs.readFileSync(jsPath, 'utf8');

// The pattern uses backticks, let's find it by searching for the unique part
const searchMarker = "navigator.serviceWorker.addEventListener(`controllerchange`";
const idx = jsContent.indexOf(searchMarker);
if (idx === -1) {
    console.log('Could not find controllerchange listener');
    process.exit(1);
}

// Find the full listener block to replace
// Pattern: navigator.serviceWorker.addEventListener(`controllerchange`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.location.reload())})
const startIdx = idx;
// Find the end - should end with "})})"
const endMarker = "window.location.reload()`()})`";
const endIdx = jsContent.indexOf("window.location.reload()", startIdx);
if (endIdx === -1) {
    console.log('Could not find window.location.reload in controllerchange');
    process.exit(1);
}

// Find the closing })
const closeIdx = jsContent.indexOf(")})", endIdx);
if (closeIdx === -1) {
    console.log('Could not find closing of controllerchange handler');
    process.exit(1);
}

const oldBlock = jsContent.substring(startIdx, closeIdx + 3);
console.log('Found old block:', oldBlock);

// Replace with throttled version
const newBlock = `navigator.serviceWorker.addEventListener(\`controllerchange\`,()=>{!n&&navigator.serviceWorker.controller&&(n=!0,window.__lastSWReload=window.__lastSWReload||0,Date.now()-window.__lastSWReload>15000&&(window.__lastSWReload=Date.now(),window.location.reload()))})`;

jsContent = jsContent.replace(oldBlock, newBlock);

fs.writeFileSync(jsPath, jsContent);
console.log('File updated. New size:', jsContent.length);

// Verify
const content = fs.readFileSync(jsPath, 'utf8');
const newIdx = content.indexOf("controllerchange");
if (newIdx > -1) {
    console.log('Verify:', content.substring(newIdx - 30, newIdx + 200));
}
