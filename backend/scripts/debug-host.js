const express = require('express');
const app = express();
app.set('trust proxy', 1);
app.get('*', (req, res) => {
  console.log('Host:', req.get('host'));
  console.log('X-Forwarded-Host:', req.get('x-forwarded-host'));
  console.log('X-Forwarded-Proto:', req.get('x-forwarded-proto'));
  console.log('secure:', req.secure);
  console.log('originalUrl:', req.originalUrl);
  console.log('protocol:', req.protocol);
  res.send('ok');
});
app.listen(9999, () => console.log('Debug server listening on 9999'));