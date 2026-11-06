const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');
const code = fs.readFileSync('/var/www/velsoie/frontend/dist/sw.js', 'utf8');
try {
    acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script' });
    console.log('Syntax OK - valid JavaScript');
} catch(e) {
    console.log('Syntax error at position', e.pos);
    console.log('Error:', e.message);
    const start = Math.max(0, e.pos - 50);
    const end = Math.min(code.length, e.pos + 100);
    console.log('Context:', JSON.stringify(code.substring(start, end)));
}
