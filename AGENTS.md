# ThreeJSWebGPUStormSea Repository Instructions

## Scope

ThreeJSWebGPUStormSea is a single static page, `index.html`, with no build step. Assets live in `assets/` (Poly Haven CC0: the `dutch_ship_medium` glTF with 1k textures, and the `aristea_wreck_puresky` HDRI as a 2k `.hdr` for light plus an 8k JPG for the background). Node checks live in `checks/`. Its runtime is three.js r187 (`three/webgpu` and `three/tsl` ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- The scene logic lives between `// SIM-START` and `// SIM-END`. It is plain JavaScript with no THREE or DOM use, so `checks/sim-check.mjs` can cut it out and run it. The Python terminal version (`PythonProjects/PythonStormSeaTerminal/stormsea.py`) is a line-for-line port with the same constants, mulberry32 `rng`, spectrum, FFT, ship, cameras and lightning; keep the two in step and rerun its `checks/js-twin.mjs` after any SIM change.
- Ocean: two cascades in `CASCADES` (512 m swell, 40 m chop with `boost` 2.5), 256 × 256 on the GPU, 64 × 64 on the CPU fallback. `weatherAmps(N, weather, xis)` scales the Phillips spectrum so the seeded sea's time-averaged `Hs = 4σ` equals `WEATHERS[w].hs`. Weather changes only swap amplitude buffers and blend them with `uBlend` over `BLEND_TIME` = 4 s.
- The GPU kernel (`GPUOcean`) and the CPU code (`ifftStage`, `ifft2`, `packedSpectra`, `oceanFields`) use the same packing and the same Stockham indexing: inverse sign, no 1/N, result times `(-1)^(x+y)`. `window.__storm.gpuCheck()` compares the GPU result with the CPU one in the browser.
- Ship: `shipStep` floats the ship on `buoyHeight`, the direct sum of cascade-0 waves with `|k| < K_BUOY` (wavelength over 9 m), at bow, stern, port, starboard and centre, through damped springs (`SPRING`). The model sits `SHIP.draft` = 1.3 m down. The sea is pushed down to `SHIP.deck` inside the hull ellipse (`hullX`, `hullZ`) in the ocean vertex shader.
- Weathers (`WEATHERS`): `calm`, `rough`, `storm`, each with wind, hs, chop, rain, lightning, fog, sky, sun and spray. Lightning strikes on its own only in a storm, every `BOLT.minGap` to `minGap + spanGap` seconds, in a cone around the camera's direction. `boltPath`'s main channel ends exactly on its target.
- Cameras: `auto` cycles `SHOT_ORDER` every `SHOT_TIME` = 11 s with a `SHOT_BLEND` = 2.6 s smoothstep; `free` uses OrbitControls. No camera goes below the long-wave surface plus `CAM_CLEAR` = 1.4 m.
- The render scale is `devicePixelRatio × state.scale`; in `auto` it steps between 0.5 and 1 every 2 s to hold the target FPS. The meter shows FPS, frame time, drawing-buffer size, megapixels, scale, backend and FFT size.
- Keys: `W` weather, `C` camera, `L` lightning, `H` hide the interface, `Space` pause. Keys and the panel change the same state and `syncPanel` copies it back. A focused panel button or slider keeps Space and Enter for itself; shortcuts ignore Cmd, Ctrl and Alt combinations.
- URL options: `weather` (default `storm`), `cpu=1` (CPU ocean), `webgl=1` (force the WebGL2 backend, which also uses the CPU ocean).
- The hamburger button opens and closes the settings with correct `aria-expanded`. Keep `[hidden] { display: none !important; }`.
- `prefers-reduced-motion` starts paused.
- When neither WebGPU nor WebGL2 is available, the page shows `#nogl` instead of a blank screen.
- Keep the `window.__storm` test hook (`state`, `ship`, `sky`, `scene`, `objects`, `fps`, `sim`, `setWeather`, `setWeatherNow`, `setShot`, `strikeAt`, `drawAt`, `gpuCheck`). `drawAt(t)` restarts the ship, steps the scene to t seconds in 1/30 s steps, pauses and draws that frame.
- Change the look only when the project owner asks, one part at a time.
- The owner approved the current look on 2026-12-20.

## Deployment and visit counter

The site is served by the shared `threejs-sites` Cloudflare Worker, deployed from the `stl-edge` repository. The Worker answers `/api/visits` and holds the D1 binding `DB` (database `sudarshantechlabs-visits`); this page counts in the row `stormsea`. `functions/api/visits.js` is the older Cloudflare Pages version of the endpoint, kept but not deployed: changing it does not change the live site.

## Verification

Syntax-check the module script before committing:

```sh
awk '/<script type="module">/{f=1;next}/<\/script>/{f=0}f' index.html > /tmp/stormsea-check.mjs && node --check /tmp/stormsea-check.mjs
```

The Node checks live in `checks/`. Run everything below from `checks/`. First fetch the vendor files into `checks/vendor/` (ignored by Git):

```sh
for f in three.core.js three.webgpu.js three.tsl.js; do curl --create-dirs -fsSLo vendor/$f https://cdn.jsdelivr.net/npm/three@0.187.0/build/$f; done
```

Then run each check and its control:

```sh
node sim-check.mjs      # exit 0: FFT = direct DFT, one mode = one cosine, Hs per weather within 10%, buoyancy sum = FFT grid, ship pitch calm < storm, lightning storm-only and on target, camera above water, determinism
node control-sim.mjs    # exit 1: same check with the FFT twiddle sign flipped (exit 2 means it could not run)
node api-check.mjs      # exit 0: import map pins three@0.187.0, vendor is r187, every THREE.* and TSL name the page uses exists in r187
node control-api.mjs    # exit 1: same check with a removed API (THREE.sRGBEncoding) added to the page (exit 2 means it could not run)
```

Shader, WebGPU and asset errors do not show up in these checks. Serve the folder (`python3 -m http.server -b 127.0.0.1`), open it in a WebGPU browser, check the console, and run `await __storm.gpuCheck()` (relative error should be about 1e-7). The bind address is not optional: without it `http.server` listens on every interface. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
