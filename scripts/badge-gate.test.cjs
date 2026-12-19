const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const root = process.cwd();
const prefix = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const fixture = fs.mkdtempSync(path.join(prefix, 'olympus-badge-gate-'));
try {
  const manifest = JSON.parse(fs.readFileSync('screenshots/assets.manifest.json', 'utf8'));
  for (const rel of ['scripts/assets-check.mjs', 'scripts/docs-regen.mjs', 'scripts/guide-data.mjs',
    'VERSION', 'README.md', 'ROADMAP.md', 'docs/guide.html', 'docs/guide.manifest.json',
    'screenshots/assets.manifest.json', 'screenshots/olympus.png', 'public/badge-bar.svg',
    ...Object.keys(manifest.files)]) {
    const dest = path.join(fixture, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(root, rel), dest);
  }
  const gate = path.join(fixture, 'scripts/assets-check.mjs');
  let result = spawnSync(process.execPath, [gate], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  function rejectsDrift(rel, replace, expected, updateManifest = false) {
    const file = path.join(fixture, rel);
    const original = fs.readFileSync(file, 'utf8');
    const changed = replace(original);
    assert.notEqual(changed, original, `fixture mutation did not change ${rel}`);
    fs.writeFileSync(file, changed);
    const manifestPath = path.join(fixture, 'screenshots/assets.manifest.json');
    const originalManifest = fs.readFileSync(manifestPath, 'utf8');
    if (updateManifest) {
      const currentManifest = JSON.parse(originalManifest);
      currentManifest.files[rel] = createHash('sha256').update(changed).digest('hex');
      fs.writeFileSync(manifestPath, JSON.stringify(currentManifest));
    }
    const run = spawnSync(process.execPath, [gate], { encoding: 'utf8' });
    assert.notEqual(run.status, 0, `gate must reject drift in ${rel}`);
    assert.match(run.stderr, expected);
    fs.writeFileSync(file, original);
    fs.writeFileSync(manifestPath, originalManifest);
  }
  rejectsDrift('public/badge-bar.svg', (text) =>
    text.replace(/(data-field="version">)[^<]+/, (_, prefix) => `${prefix}0.0.0`), /badge.*version/i);
  rejectsDrift('public/badge-bar.svg', (text) =>
    text.replace(/(aria-label="OLYMPUS v)[0-9.]+/, '$10.0.0'), /badge.*accessible.*version/i);
  rejectsDrift('public/header.svg', (text) =>
    text.replace(/>v[0-9.]+<\/text>/, '>v0.0.0</text>'), /header.*version/i, true);
  rejectsDrift('README.md', (text) =>
    text.replace(/OLYMPUS v[0-9.]+ · README\.md/, 'OLYMPUS v0.0.0 · README.md'), /README.*version/i);

  const badge = path.join(fixture, 'public/badge-bar.svg');
  fs.writeFileSync(badge, fs.readFileSync(badge, 'utf8').replace(
    /(data-field="version">)[^<]+/, (_, prefix) => `${prefix}0.0.0`,
  ));
  const regen = path.join(fixture, 'scripts/docs-regen.mjs');
  result = spawnSync(process.execPath, [regen, '--check'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, 'docs regeneration check must detect the bare badge version');
  assert.match(result.stderr, /public\/badge-bar\.svg/);
  result = spawnSync(process.execPath, [regen, '--write'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(badge, 'utf8').match(/data-field="version">([^<]+)</)?.[1],
    fs.readFileSync(path.join(fixture, 'VERSION'), 'utf8').trim());
  result = spawnSync(process.execPath, [regen, '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  console.log('badge gate: four independent drifts rejected; generator repairs bare version');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}
