const fs = require('fs');
const code = fs.readFileSync('/var/www/velsoie/frontend/dist/sw.js', 'utf8');

// Look at the specific error position
const pos = 9513;
console.log('Characters around 9513:');
for (let i = pos - 30; i < pos + 50; i++) {
    console.log(`  [${i}]:`, JSON.stringify(code[i]), code.charCodeAt(i));
}

// Check for any unusual characters
for (let i = code.length - 200; i < code.length; i++) {
    if (code.charCodeAt(i) > 126 || code.charCodeAt(i) < 32) {
        console.log(`  [${i}]: UNUSUAL char code`, code.charCodeAt(i));
    }
}
