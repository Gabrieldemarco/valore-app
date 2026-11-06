const fs = require('fs');
const acorn = require('/tmp/test-acorn/node_modules/acorn');

// Read the original sw.js from the frontend source to see what it should look like
const originalPath = '/var/www/velsoie/frontend/dist/sw.js';
const code = fs.readFileSync(originalPath, 'utf8');

// Show context before and after the error position
const pos = 9513;
const start = Math.max(0, pos - 200);
const end = Math.min(code.length, pos + 300);
console.log('Context around error:');
console.log(code.substring(start, end));

// Also check if there's a backup of the original sw.js
const backupPath = '/var/www/velsoie/frontend/dist/sw.js.bak';
if (fs.existsSync(backupPath)) {
    console.log('\n\nBackup exists');
    const backup = fs.readFileSync(backupPath, 'utf8');
    try {
        acorn.parse(backup, { ecmaVersion: 2020, sourceType: 'script' });
        console.log('Backup syntax OK');
    } catch(e) {
        console.log('Backup also has syntax error at position', e.pos);
    }
} else {
    console.log('\n\nNo backup exists');
}
