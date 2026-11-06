const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

const swPath = '/var/www/velsoie/frontend/dist/sw.js';
let content = fs.readFileSync(swPath, 'utf8');

// Remove my appended code first (find everything after ';;')
// The original SW ends with })())}); and then we appended code starting with ;;self.addEventListener
// Actually, let me find the original SW end by looking for the pattern that was there before my edits

// The original workbox SW's last handler (activate) has this pattern:
// ...await self.clients.claim()})())});
// Let me search for "})())});" which is the original end
const origEndIdx = content.indexOf("})())});");
console.log('First occurrence of original end pattern:', origEndIdx);

if (origEndIdx > -1) {
    const origPart = content.substring(0, origEndIdx + 8);
    console.log('Original part length:', origPart.length);
    console.log('Last 100 chars of original:', JSON.stringify(origPart.slice(-100)));
    
    try {
        acorn.parse(origPart, { ecmaVersion: 2022, sourceType: 'script' });
        console.log('Original part: syntax OK');
    } catch(e) {
        console.log('Original part syntax error at position', e.pos);
        const start = Math.max(0, e.pos - 100);
        const end = Math.min(origPart.length, e.pos + 100);
        console.log('Context:', JSON.stringify(origPart.substring(start, end)));
    }
}
