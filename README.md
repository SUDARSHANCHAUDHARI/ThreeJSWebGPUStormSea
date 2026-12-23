# ThreeJSWebGPUStormSea

**Live demo:** https://stormsea-three.sudarshantechlabs.com

![License: MIT](https://img.shields.io/badge/license-MIT-green) ![three.js r187](https://img.shields.io/badge/three.js-r187-black) ![WebGPU](https://img.shields.io/badge/platform-WebGPU-blue)

> A wooden sailing ship pushes through a storm on a real FFT ocean, rendered live in the browser with three.js WebGPU compute shaders, with spray, rain, lightning, slow cinematic cameras and an on-screen frame-rate meter.

ThreeJSWebGPUStormSea is a single-page WebGPU piece. A three-masted Dutch ship sails into the waves and rises, pitches and rolls on them. The sea is a Fourier (FFT) ocean computed on the GPU every frame, from long swells to small chop, with foam where the waves break. The weather moves smoothly between calm, rough and storm; in a storm, rain sweeps across the camera and lightning strikes the sea. The cameras cut between slow shots on their own, or you can fly around the ship yourself. It is for anyone who wants to see what WebGPU can do in a browser tab, and a frame-rate meter shows exactly how hard it is working.

## Screenshots

![ThreeJSWebGPUStormSea screenshot 1: the storm on load](screenshots/screenshot-1.jpg)
![ThreeJSWebGPUStormSea screenshot 2: the free camera after a drag](screenshots/screenshot-2.jpg)
![ThreeJSWebGPUStormSea screenshot 3: lightning after pressing L](screenshots/screenshot-3.jpg)
![ThreeJSWebGPUStormSea screenshot 4: the menu open](screenshots/screenshot-4.jpg)
![ThreeJSWebGPUStormSea screenshot 5: the weather switched to calm](screenshots/screenshot-5.jpg)

## Overview

Each frame the GPU runs 36 compute passes: per cascade it builds the wave spectrum for this moment, runs a 256 × 256 inverse FFT (8 row stages and 8 column stages of a radix-2 Stockham kernel), and writes the displacement, slopes and foam into two storage textures. The ocean surface is one big ring-shaped mesh centred on the camera that reads those textures. The ship floats on the same sea: its heave, pitch and roll come from the long waves summed directly in JavaScript at five points along the hull, so it matches what the GPU draws. All the scene logic (the spectrum, the FFT, the ship, the cameras and the lightning) is plain JavaScript, shared line for line with the terminal version, [PythonStormSeaTerminal](https://github.com/SUDARSHANCHAUDHARI/PythonStormSeaTerminal). There is no npm install and no build step.

## Features

- **FFT ocean on the GPU**: two cascades, a 512 m swell tile and a 40 m chop tile, each 256 × 256, with choppy crests and whitecap foam from the Jacobian that fades over about 1.6 s.
- **Weather**: **Calm** (0.9 m waves), **Rough** (2.4 m, light rain) and **Storm** (6 m, heavy rain, lightning). Switching blends the sea, sky, fog, rain and light over 4 seconds.
- **The ship**: a Poly Haven Dutch ship (CC0) with photo textures, riding the waves on springs, with bow spray when it slams into a wave. The water is kept out of the hull.
- **Lightning**: in a storm it strikes every 2.5 to 7.5 s in the direction you are looking, as a branching bolt that lights the sky, the sea and the ship. Click the sea to strike there in any weather, or press `L`.
- **Cameras**: **Auto** cuts between five slow shots (chase, side, bow, orbit, high) every 11 s with a 2.6 s blend; pick one, or **Free** to drag around the ship. The camera never dips below the long swell.
- **Sky and light**: a real photographed sky (Poly Haven, CC0) lights the scene and fills the background; the sun is found from the sky's brightest pixels. Storms grey and darken it.
- **Frame-rate meter**: FPS, frame time, render size in pixels and megapixels, render scale, WebGPU or WebGL2, and the ocean's FFT size. On an Apple M4 Pro in Chrome Beta (December 2026), the storm at 2880 × 1800 with WebGPU and full render scale showed 144 FPS, which is that display's limit.
- **Adaptive render scale**: with **Auto**, the render scale steps between 0.5 and 1 to hold the target frame rate (30, 60 or 120). Or fix it at 0.5, 0.75 or 1.
- A hamburger button opens the settings: **Weather**, **Camera**, **Render scale**, **Target FPS**, **Field of view** and **Film grain**.
- Keyboard shortcuts: `W` weather, `C` camera, `L` lightning, `H` hide the interface, `Space` pause.
- URL options: `?weather=calm` (or `rough`, `storm`; it starts in a storm), `?cpu=1` (CPU ocean), `?webgl=1` (force WebGL2).
- Without WebGPU it falls back to WebGL2 with a 64 × 64 ocean computed on the CPU; without either, it shows a plain message instead of a blank screen.
- Reduced-motion support: with `prefers-reduced-motion`, the scene starts paused.

## Usage

Open the page through any static file server:

```sh
git clone https://github.com/SUDARSHANCHAUDHARI/ThreeJSWebGPUStormSea.git
cd ThreeJSWebGPUStormSea
python3 -m http.server -b 127.0.0.1 8080
# open http://127.0.0.1:8080
```

Requirements: a current Chrome, Edge or Safari with WebGPU (or any browser with WebGL 2 for the fallback) and an internet connection. three.js and the fonts load from a CDN; the ship and sky (about 16 MB) load from `assets/`.

## How It Works

- **Spectrum.** Each cascade has a fixed field of seeded complex Gaussian noise and a Phillips spectrum for the weather's wind (8, 15 or 25 m/s), with waves against the wind cut to a quarter. The amplitudes are scaled so that this seeded sea's time-averaged wave height `Hs = 4σ` is exactly the weather's value. Changing the weather only uploads new amplitudes; the GPU blends old and new.
- **FFT.** Four complex spectra are packed per cell (height and x-displacement, z-displacement and x-slope, z-slope and ∂Dx/∂x, ∂Dz/∂z and ∂Dx/∂z), so two `vec4` buffers carry all eight real fields through one inverse FFT. The Stockham kernel needs no bit-reversal; the result is multiplied by `(-1)^(x+y)` to centre the spectrum.
- **Surface.** Displacement moves the mesh vertices, and the slopes give the normal per pixel. Foam builds where the Jacobian drops below 0.5 and fades on its own. The water is a physical material with the index of refraction of water (1.33), so reflections follow the Fresnel curve.
- **Ship.** The long waves (wavelengths over 9 m) are summed directly at the bow, stern, both sides and the centre. Heave, pitch and roll follow those heights through damped springs (2.1 rad/s, damping 0.62), and the ship sails at 3.2 m/s into the waves.
- **Hull mask.** Inside the hull's footprint, sea vertices above the deck are pushed down to it, so waves do not wash through the hold.
- **Spray and rain.** Both are stateless: each particle's position comes from its index and the time. Spray rides in the ship's frame; rain falls in a 70 m box around the camera and fades near the lens.
- **Lightning.** A seeded random walk from the 420 m cloud base down to the target, with forks; the main channel ends exactly on the target. The flash is three fading pulses over 1.2 s.
- **Same scene every time.** All randomness comes from a seeded mulberry32 generator, so the sea, the ship and the storm start the same on every load and match the terminal version.

## Tech Stack

- [three.js](https://threejs.org/) r187 (`WebGPURenderer`, TSL compute shaders, `RenderPipeline` with bloom), loaded as ES modules from jsDelivr through an import map
- WebGPU, with WebGL 2 as the fallback
- HTML and CSS, no framework and no build step
- Fonts: Inter and JetBrains Mono from Google Fonts
- Assets (CC0, [Poly Haven](https://polyhaven.com/)): the `dutch_ship_medium` model with 1k textures, and the `aristea_wreck_puresky` HDRI (2k HDR for light, 8k JPG for the background)
- Node checks: three.js r187 (MIT), fetched into `checks/vendor/` and not committed

## Deployment

Served by the shared **threejs-sites** Cloudflare Worker at
**https://stormsea-three.sudarshantechlabs.com**. A push to `main` does not deploy: after a change, redeploy from the `stl-edge` repo.

`_headers` adds the security headers. There is no `_redirects`: it is one page with no routes.

**Visit counter.** The page calls `/api/visits` (GET reads, POST adds one), which the shared Worker answers; the Worker holds the D1 binding `DB` to `sudarshantechlabs-visits`. The page counts one visit per browser per day and shows the total in the bottom-right corner. The count is in the row `stormsea`; the table creates itself. On a local server, or if the endpoint cannot be reached, the counter stays hidden. `functions/api/visits.js` is the older Cloudflare Pages version of the endpoint, kept but not deployed.

## License

MIT © 2026 Sudarshan Kishor Chaudhari (SudarshanTechLabs) — see [LICENSE](LICENSE). The ship and sky are CC0 from Poly Haven.

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
