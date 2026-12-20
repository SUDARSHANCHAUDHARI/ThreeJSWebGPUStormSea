// Known-answer checks for the scene logic in ../index.html (the block between SIM-START and SIM-END).
// It is plain JavaScript, so this cuts it out and runs it in Node with no browser and no three.js.
//  1. ifft2 (the Stockham kernel the GPU runs) equals a direct inverse DFT on random input.
//  2. One cosine mode comes back as one wave of the right height and wavelength.
//  3. The measured wave height Hs = 4 sigma of each weather, averaged over six moments, is within 10% of the table's hs.
//  4. The ship's long-wave sum (buoyHeight) equals the FFT grid at grid points when only those waves are kept.
//  5. The ship rides the waves: it pitches more in a storm than in calm, and never flips.
//  6. Lightning: bolts end exactly on their target; storms strike every 2.5 to 7.5 s; calm never strikes.
//  7. The camera never goes under the water, in every shot.
//  8. Same seed, same numbers: two runs agree exactly.
// Usage: node sim-check.mjs    (exit 0 = pass)    control: node control-sim.mjs (must exit 1)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const pageSource = () => readFileSync(here('../index.html'), 'utf8');

export function loadSim(src) {
  const m = src.match(/\/\/ SIM-START([\s\S]*?)\/\/ SIM-END/);
  assert.ok(m, 'SIM-START / SIM-END block not found');
  const names = ['G', 'SEED', 'CASCADES', 'WEATHERS', 'WEATHER_ORDER', 'SHIP', 'SHOTS', 'SHOT_ORDER', 'CAM_CLEAR', 'BOLT', 'K_BUOY',
    'mulberry32', 'negIndex', 'makeXi', 'weatherAmps', 'ifft2', 'packedSpectra', 'oceanFields', 'jacobian',
    'makeBuoy', 'buoyUpdate', 'buoyHeight', 'makeShip', 'shipStep', 'cameraPose', 'flashLevel', 'boltPath',
    'makeSky', 'strike', 'skyStep'];
  return new Function(`${m[1]}\nreturn { ${names.join(', ')} };`)();
}

export function check(S) {
  const out = [];

  // 1. FFT against a direct DFT.
  {
    const N = 8, rng = S.mulberry32(7);
    const re = new Float64Array(N * N).map(() => rng() - 0.5), im = new Float64Array(N * N).map(() => rng() - 0.5);
    const r0 = re.slice(), i0 = im.slice();
    S.ifft2(re, im, N);
    let err = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let sr = 0, si = 0;
      for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
        const a = 2 * Math.PI * (u * x + v * y) / N, c = Math.cos(a), s = Math.sin(a);
        const k = v * N + u;
        sr += r0[k] * c - i0[k] * s; si += r0[k] * s + i0[k] * c;
      }
      err = Math.max(err, Math.abs(sr - re[y * N + x]), Math.abs(si - im[y * N + x]));
    }
    assert.ok(err < 1e-9, `ifft2 differs from the direct DFT by ${err}`);
    out.push(`fft: ifft2 = direct inverse DFT on 8x8, max error ${err.toExponential(2)}`);
  }

  // 2. A single cosine: amplitude 1 in mode (n, m) and its mirror gives cos(2 pi (n x + m y) / N) * 2.
  {
    const N = 16, n = 3, m = 5;
    const re = new Float64Array(N * N), im = new Float64Array(N * N);
    re[m * N + n] = 1; re[((N - m) % N) * N + ((N - n) % N)] = 1;
    S.ifft2(re, im, N);
    let err = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      err = Math.max(err, Math.abs(re[y * N + x] - 2 * Math.cos(2 * Math.PI * (n * x + m * y) / N)), Math.abs(im[y * N + x]));
    }
    assert.ok(err < 1e-12, `single mode came back wrong by ${err}`);
    out.push(`fft: one mode returns one cosine of height 2, error ${err.toExponential(2)}`);
  }

  // 3. Hs per weather, measured on the 256 x 256 grids of both cascades (the page's GPU size).
  {
    const N = 256;
    const xi = S.CASCADES.map((c, ci) => S.makeXi(N, S.SEED + ci * 7919));
    const rows = [];
    for (const name of S.WEATHER_ORDER) {
      const amps = S.weatherAmps(N, S.WEATHERS[name], xi);
      const times = [0, 7.3, 13.1, 29.9, 41.7, 60.2];
      let v = 0;
      for (const t of times) {
        S.CASCADES.forEach((c, ci) => {
          const f = S.oceanFields(N, c.L, xi[ci], amps[ci], amps[ci], 1, t);
          let s = 0, s2 = 0;
          for (const h of f.h) { s += h; s2 += h * h; }
          v += (s2 / f.h.length - (s / f.h.length) ** 2) / times.length;
        });
      }
      const hs = 4 * Math.sqrt(v), want = S.WEATHERS[name].hs;
      assert.ok(Math.abs(hs - want) / want < 0.1, `${name}: measured Hs ${hs.toFixed(2)} m, table ${want} m`);
      rows.push(`${name} ${hs.toFixed(2)}/${want}`);
    }
    out.push(`waves: measured Hs vs table (m): ${rows.join(', ')}`);
  }

  // 4. buoyHeight equals the FFT surface at grid points when the spectrum keeps only the long waves.
  {
    const N = 64, L = S.CASCADES[0].L;
    const xi = S.makeXi(N, S.SEED);
    const amps = S.weatherAmps(N, S.WEATHERS.storm, [xi, S.makeXi(N, S.SEED + 7919)])[0];
    const dk = 2 * Math.PI / L;
    const masked = amps.map((a, i) => {
      const x = i % N, y = (i - x) / N;
      const k = Math.hypot((x - N / 2) * dk, (y - N / 2) * dk);
      return k < S.K_BUOY ? a : 0;
    });
    const f = S.oceanFields(N, L, xi, masked, masked, 1, 5.3);
    const b = S.makeBuoy(N, xi);
    S.buoyUpdate(b, masked, masked, 1, 5.3);
    let err = 0, peak = 0;
    for (const i of [0, 77, 1234, 2049, 4095]) {
      const x = i % N, y = (i - x) / N;
      err = Math.max(err, Math.abs(S.buoyHeight(b, x * L / N, y * L / N) - f.h[i]));
      peak = Math.max(peak, Math.abs(f.h[i]));
    }
    assert.ok(err < 1e-9, `buoyHeight differs from the FFT grid by ${err}`);
    out.push(`buoyancy: direct sum = FFT at 5 grid points, max error ${err.toExponential(2)} (heights up to ${peak.toFixed(2)} m)`);
  }

  // 5-7. Run the ship, sky and camera for 120 s at 30 fps in calm and in storm.
  const run = (name) => {
    const N = 64;
    const xi = S.makeXi(N, S.SEED);
    const amps = S.weatherAmps(N, S.WEATHERS[name], [xi, S.makeXi(N, S.SEED + 7919)]);
    const b = S.makeBuoy(N, xi);
    const H = (x, z) => S.buoyHeight(b, x, z);
    const ship = S.makeShip(), sky = S.makeSky(S.SEED + 1);
    let maxPitch = 0, maxRoll = 0, strikes = 0, minClear = Infinity, ends = 0;
    const trace = [];
    for (let step = 1; step <= 3600; step++) {
      const t = step / 30;
      S.buoyUpdate(b, amps[0], amps[0], 1, t);
      S.shipStep(ship, 1 / 30, t, H, S.WEATHERS[name]);
      for (const mode of ['auto', ...S.SHOT_ORDER]) {
        const p = S.cameraPose(mode, t, ship, H);
        minClear = Math.min(minClear, p.pos[1] - H(p.pos[0], p.pos[2]));
      }
      const pose = S.cameraPose('auto', t, ship, H);
      const yaw = Math.atan2(-(pose.look[2] - pose.pos[2]), pose.look[0] - pose.pos[0]);
      const r = S.skyStep(sky, t, S.WEATHERS[name], pose.pos[0], pose.pos[2], yaw);
      if (r.made) {
        strikes++;
        const last = r.made.path.main[r.made.path.main.length - 1];
        if (last[0] === r.made.x && last[1] === 0 && last[2] === r.made.z) ends++;
      }
      maxPitch = Math.max(maxPitch, Math.abs(ship.pitch));
      maxRoll = Math.max(maxRoll, Math.abs(ship.roll));
      if (step % 300 === 0) trace.push(ship.x, ship.z, ship.heave, ship.pitch, ship.roll, pose.pos[1]);
    }
    return { maxPitch, maxRoll, strikes, ends, minClear, trace };
  };
  const calm = run('calm'), storm = run('storm');
  const deg = (r) => (r * 180 / Math.PI).toFixed(1);
  assert.ok(storm.maxPitch > calm.maxPitch * 1.5, `storm pitch ${deg(storm.maxPitch)}° is not well above calm ${deg(calm.maxPitch)}°`);
  assert.ok(storm.maxPitch < Math.PI / 6 && storm.maxRoll < Math.PI / 4, 'the ship tips too far');
  out.push(`ship: max pitch calm ${deg(calm.maxPitch)}°, storm ${deg(storm.maxPitch)}°; max roll storm ${deg(storm.maxRoll)}°`);
  assert.equal(calm.strikes, 0, 'lightning struck in calm weather');
  assert.ok(storm.strikes >= 120 / 7.5 - 1 && storm.strikes <= 120 / 2.5 + 1, `storm made ${storm.strikes} strikes in 120 s`);
  assert.equal(storm.ends, storm.strikes, 'a bolt did not end on its target');
  const b = S.boltPath(S.mulberry32(5), 12.5, -40);
  assert.deepEqual(b.main[b.main.length - 1], [12.5, 0, -40]);
  assert.equal(b.main[0][1], S.BOLT.top);
  out.push(`lightning: calm 0 strikes, storm ${storm.strikes} in 120 s, every bolt ends on its target`);
  assert.ok(calm.minClear >= S.CAM_CLEAR - 1e-9 && storm.minClear >= S.CAM_CLEAR - 1e-9, 'a camera went under the water');
  out.push(`camera: lowest clearance over the long waves ${Math.min(calm.minClear, storm.minClear).toFixed(2)} m (floor ${S.CAM_CLEAR} m)`);

  // 8. Determinism.
  assert.deepEqual(run('storm').trace, storm.trace, 'two runs with the same seed differ');
  out.push('determinism: two storm runs match exactly');
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const line of check(loadSim(pageSource()))) console.log(line);
}
