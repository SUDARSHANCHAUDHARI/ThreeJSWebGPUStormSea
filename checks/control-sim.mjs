// Control for sim-check.mjs: the same checks with the FFT twiddle sign flipped (a forward transform where an
// inverse one belongs). The GPU kernel copies this indexing, so the check must catch it. It must fail.
import assert from 'node:assert/strict';
let check, loadSim, pageSource;
try {
  ({ check, loadSim, pageSource } = await import('./sim-check.mjs'));
} catch (err) { console.error(`control could not run: ${err.message}`); process.exit(2); }

const good = 'const a = Math.PI * k / p;';
const src = pageSource();
// Exit 1 only for the expected failure; anything else (twiddle line moved, setup error) is exit 2, not a pass.
try {
  assert.equal(src.split(good).length, 2, 'twiddle line not found exactly once');
} catch (err) { console.error(`control could not run: ${err.message}`); process.exit(2); }
try {
  check(loadSim(src.replace(good, 'const a = -Math.PI * k / p;')));
} catch (err) {
  if (/ifft2 differs/.test(err.message)) { console.log(`control failed as expected: ${err.message}`); process.exit(1); }
  console.error(`control could not run: ${err.message}`);
  process.exit(2);
}
console.log('control passed: sim-check cannot tell a wrong FFT sign');
