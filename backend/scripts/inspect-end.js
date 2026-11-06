const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');
const code = fs.readFileSync('/var/www/velsoie/frontend/dist/sw.js', 'utf8');

// Look at the exact last 200 characters with char codes
console.log('Last 200 chars:');
for (let i = Math.max(0, code.length - 200); i < code.length; i++) {
    console.log(`[${i}]: code:${code.charCodeAt(i)} char:${JSON.stringify(code[i])}`);
}
