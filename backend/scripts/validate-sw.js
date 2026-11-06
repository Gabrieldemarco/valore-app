const fs = require('fs');
try {
    const code = fs.readFileSync('/var/www/velsoie/frontend/dist/sw.js', 'utf8');
    new Function(code);
    console.log('Syntax OK - valid JavaScript');
    console.log('File size:', code.length);
} catch(e) {
    console.log('Syntax error:', e.message);
}
