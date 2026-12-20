// Check that ../index.html runs on three.js r187 as pinned. It reads the page and the vendored r187 builds as text
// (the WebGPU builds expect a browser, so they are not imported):
// 1. The import map pins three@0.187.0 for every entry, and the page mentions no other three.js version.
// 2. The vendored files are r187 (REVISION = '187' in three.core.js, which three.webgpu.js builds on).
// 3. Every THREE.<name> the page uses is exported by three.webgpu.js r187.
// 4. Every name the page imports from 'three/tsl' is exported by three.tsl.js r187.
// Usage: node api-check.mjs            (needs checks/vendor/three.core.js, three.webgpu.js and three.tsl.js, see AGENTS.md)
//        control: node control-api.mjs (same check with a removed API added to the page; must fail)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const pageSource = () => readFileSync(here('../index.html'), 'utf8');
const VERSION = '0.187.0';

function exportsOf(file) {
  assert.ok(existsSync(file), `${file} is missing; fetch it first (see AGENTS.md)`);
  const text = readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) names.add(name);
    }
  }
  for (const m of text.matchAll(/export\s+\*\s+from\s+'([^']+)'/g)) names.add(`*${m[1]}`);
  return { names, text };
}

const gpu = exportsOf(here('./vendor/three.webgpu.js'));
const core = exportsOf(here('./vendor/three.core.js'));
const tsl = exportsOf(here('./vendor/three.tsl.js'));

export function check(src) {
  const rev = [...core.text.matchAll(/REVISION\s*=\s*'(\d+)'/g)].map((m) => m[1]);
  assert.ok(rev.includes('187'), `vendor three.core.js REVISION is ${rev.join(',') || 'missing'}, expected 187`);
  assert.ok(gpu.text.includes("from './three.core.js'"), 'vendor three.webgpu.js does not build on three.core.js');

  const map = src.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(map, 'import map not found in index.html');
  const imports = JSON.parse(map[1]).imports;
  for (const [key, url] of Object.entries(imports)) {
    assert.ok(url.startsWith(`https://cdn.jsdelivr.net/npm/three@${VERSION}/`), `import map "${key}" is ${url}`);
  }
  const versions = new Set([...src.matchAll(/three@([\w.-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...versions], [VERSION], `page mentions three.js versions ${[...versions].join(', ')}`);

  const used = [...new Set([...src.matchAll(/\bTHREE\.([A-Za-z_]\w*)/g)].map((m) => m[1]))].sort();
  const missing = used.filter((n) => !gpu.names.has(n));
  assert.deepEqual(missing, [], `not exported by three.webgpu.js r187: ${missing.join(', ')}`);

  const imp = src.match(/import\s*\{([^}]*)\}\s*from\s*'three\/tsl'/);
  assert.ok(imp, "no import from 'three/tsl' found");
  const tslNames = imp[1].split(',').map((s) => s.trim()).filter(Boolean);
  const missingTsl = tslNames.filter((n) => !tsl.names.has(n));
  assert.deepEqual(missingTsl, [], `not exported by three.tsl.js r187: ${missingTsl.join(', ')}`);
  return { used, tslNames };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { used, tslNames } = check(pageSource());
  console.log(`import map pins three@${VERSION} for every entry; vendor REVISION 187`);
  console.log(`${used.length} THREE.* names, all in three.webgpu.js r187: ${used.join(' ')}`);
  console.log(`${tslNames.length} TSL imports, all in three.tsl.js r187`);
}
