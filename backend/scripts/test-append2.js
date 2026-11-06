const testCode2 = `self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;
console.log('Testing:', testCode2);

// Count parens
let depth = 0;
for (let i = 0; i < testCode2.length; i++) {
    if (testCode2[i] === '(') depth++;
    if (testCode2[i] === ')') depth--;
    if (depth < 0) {
        console.log('Extra ) at position', i, 'char:', testCode2[i]);
        console.log('Context:', testCode2.substring(Math.max(0, i-20), i+10));
        break;
    }
}
console.log('Final depth:', depth);

// Try a simpler version
const simple = `self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim()))});`;
const simpler = `self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c))).then(()=>self.clients.claim())))});`;
console.log('\nTesting simpler:', simpler);

// Count parens in simpler
depth = 0;
for (let i = 0; i < simpler.length; i++) {
    if (simpler[i] === '(') depth++;
    if (simpler[i] === ')') depth--;
    if (depth < 0) {
        console.log('Extra ) at position', i);
        break;
    }
}
console.log('Simpler final depth:', depth);
