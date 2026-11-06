const fs = require('fs');
const c = fs.readFileSync('/var/www/velsoie/frontend/dist/sw.js', 'utf8');
console.log('File length:', c.length);
console.log('First 100 chars:', JSON.stringify(c.substring(0, 100)));
console.log('Last 300 chars:', JSON.stringify(c.slice(-300)));

// Try to find syntax error by progressively parsing
const lines = c.split(';');
console.log('Number of segments:', lines.length);
for (let i = Math.max(0, lines.length - 5); i < lines.length; i++) {
    console.log(`Segment ${i}:`, JSON.stringify(lines[i].substring(0, 100)));
}
