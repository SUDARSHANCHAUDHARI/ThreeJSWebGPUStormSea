// Control for api-check.mjs: the same check on the page with an API three.js removed long ago
// (renderer.outputEncoding = THREE.sRGBEncoding, the pre-r152 colour setting) added. It must fail.
let check, pageSource;
try {
  ({ check, pageSource } = await import('./api-check.mjs'));
} catch (err) { console.error(`control could not run: ${err.message}`); process.exit(2); }

// Exit 1 only for the expected failure; a setup error (missing vendor file, etc.) is exit 2, not a pass.
try {
  check(`${pageSource()}\nrenderer.outputEncoding = THREE.sRGBEncoding;\n`);
} catch (err) {
  if (/not exported .*sRGBEncoding/.test(err.message)) { console.log(`control failed as expected: ${err.message}`); process.exit(1); }
  console.error(`control could not run: ${err.message}`);
  process.exit(2);
}
console.log('control passed: api-check cannot tell a removed three.js API');
