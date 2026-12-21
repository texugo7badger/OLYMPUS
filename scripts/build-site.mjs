#!/usr/bin/env node
/**
 * build-site.mjs — v0.1.42: the public static site (landing + mission).
 *
 * One host: olympus.7badger.com
 *   /          landing (landing/index.html)
 *   /mission/  the living guide (docs/guide.html)
 *
 * Vercel runs this from the repository root:
 *   installCommand: echo 'no install'
 *   buildCommand:   node scripts/build-site.mjs
 *   outputDirectory: dist-site
 *
 * The landing is a template: VERSION, battery and hygiene are injected from
 * the release artifacts so the front door never drifts from the repo. The
 * guide is copied verbatim: docs/guide.html stays the single source. SEO
 * artifacts (OG image, icon, manifest, robots, sitemap) ship with the site.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildDataBundle } from './data-bundle.mjs';

const root = process.cwd();
const out = path.join(root, 'dist-site');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const readJson = (rel) => { try { return JSON.parse(read(rel)); } catch { return null; } };

const version = read('VERSION').trim();
const stable = readJson('public/stable.json');
const hygiene = readJson('public/hygiene.json');
const battery = stable?.tests?.suites
  ? `${stable.tests.pass}/${stable.tests.suites}`
  : '—';
const hygieneGates = Array.isArray(hygiene?.gates) ? hygiene.gates : [];
const hygieneScore = hygieneGates.length
  ? `${hygieneGates.filter((g) => g.ok).length}/${hygieneGates.length}`
  : '—';
const today = new Date().toISOString().slice(0, 10);

// The landing carries the current release in the loader and the download card.
const patch = readJson('public/patch-notes.json');
const release = Array.isArray(patch?.releases) ? patch.releases[0] : null;
const patchVersion = String(patch?.current || release?.version || version).replace(/^v/, '');
const patchTitle = release?.title || 'The living machine';
const patchNote = Array.isArray(release?.highlights) ? release.highlights[0] : '';
const patchUrl = `https://github.com/texugo7badger/OLYMPUS/releases/tag/v${patchVersion}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The direct download is pinned to the tagged release asset, never "latest".
// public/releases.json is the single source: version, asset, size and SHA-256.
const releases = readJson('public/releases.json');
const releaseList = Array.isArray(releases?.releases) ? releases.releases : [];
const selected = releaseList.find((r) => String(r.version) === String(releases?.latest || patchVersion)) || releaseList[0] || null;
const dlUrl = selected?.url || `https://github.com/texugo7badger/OLYMPUS/releases/latest`;
const dlVersion = selected?.version || patchVersion;
const dlAsset = selected?.asset || `OLYMPUS-${patchVersion}-linux-x86_64.AppImage`;
const dlSize = selected?.size ? `${Math.round(selected.size / 1e6)} MB` : '—';
const dlSha = selected?.sha256 || '—';
const dlOptions = releaseList.map((r) => `<option value="${esc(r.url)}" data-version="${esc(r.version)}" data-asset="${esc(r.asset)}" data-size="${r.size ? Math.round(r.size / 1e6) + ' MB' : '—'}" data-sha="${esc(r.sha256 || '—')}"${r === selected ? ' selected' : ''}>v${esc(r.version)} · ${esc(r.date || '')}</option>`).join('');

// v0.1.58 — Android APK card (single source: public/android.json).
const android = readJson('public/android.json') || {};
const androidUrl = android.url || 'https://github.com/texugo7badger/OLYMPUS/releases';
const androidAsset = android.asset || `OLYMPUS-${version}-android.apk`;
const androidVersion = android.version || version;
const androidSize = android.size ? `${Math.max(1, Math.round(android.size / 1024))} KB` : '—';
const androidSha = android.sha256 || '—';
const androidMinSdk = android.minSdk || 26;

// v0.1.58 — next-version roadmap list for the unfolded landing (from guide DTA.road).
const nextVersions = (() => {
  try {
    const guideHtml = read('docs/guide.html');
    const start = guideHtml.indexOf('var DTA=');
    const open = guideHtml.indexOf('{', start);
    let depth = 0, quote = null, escaped = false, end = -1;
    for (let i = open; i < guideHtml.length; i++) {
      const ch = guideHtml[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) return '';
    const data = JSON.parse(guideHtml.slice(open, end + 1));
    const order = ['v0.1.68', 'v0.1.69', 'v0.1.70', 'v0.1.71', 'v0.1.72', 'v0.1.73', 'v0.1.74', 'v0.1.75', 'v0.1.76', 'v0.1.80', 'v0.1.85', 'v0.1.88', 'v0.1.90', 'v0.1.95', 'v0.1.99', 'v0.2.0', 'v0.2.1', 'v0.2.2', 'v0.2.3', 'v0.2.4', 'v0.2.5', 'v0.3.0'];
    const rows = (Array.isArray(data.road) ? data.road : [])
      .filter((r) => Array.isArray(r) && r[0] && (r[5] === 'planned' || r[5] === 'candidate') && order.includes(r[0]))
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .slice(0, 8);
    return rows.map((r) => `<li><b>${esc(r[0])}</b> — ${esc(r[2])}</li>`).join('');
  } catch { return ''; }
})();

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'mission'), { recursive: true });
mkdirSync(path.join(out, 'privacy'), { recursive: true });
mkdirSync(path.join(out, '.well-known'), { recursive: true });

let landing = read('landing/index.html');
landing = landing
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{BATTERY}}', battery)
  .replaceAll('{{HYGIENE}}', hygieneScore)
  .replaceAll('{{PATCH_VERSION}}', patchVersion)
  .replaceAll('{{PATCH_TITLE}}', esc(patchTitle))
  .replaceAll('{{PATCH_NOTE}}', esc(patchNote))
  .replaceAll('{{PATCH_URL}}', patchUrl)
  .replaceAll('{{DOWNLOAD_URL}}', dlUrl)
  .replaceAll('{{DOWNLOAD_VERSION}}', dlVersion)
  .replaceAll('{{DOWNLOAD_ASSET}}', dlAsset)
  .replaceAll('{{DOWNLOAD_SIZE}}', dlSize)
  .replaceAll('{{DOWNLOAD_SHA256}}', dlSha)
  .replaceAll('{{DOWNLOAD_OPTIONS}}', dlOptions)
  .replaceAll('{{ANDROID_URL}}', androidUrl)
  .replaceAll('{{ANDROID_ASSET}}', androidAsset)
  .replaceAll('{{ANDROID_VERSION}}', androidVersion)
  .replaceAll('{{ANDROID_SIZE}}', androidSize)
  .replaceAll('{{ANDROID_SHA256}}', androidSha)
  .replaceAll('{{ANDROID_MIN_SDK}}', String(androidMinSdk))
  .replaceAll('{{NEXT_VERSIONS}}', nextVersions);
writeFileSync(path.join(out, 'index.html'), landing);

// The deployed mission always names the release, even if the source guide is
// stamped later in the release lane. The data block remains the source of truth.
let mission = read('docs/guide.html').replace(
  /(<span class="vc" id="ver">)v[^<]+(<\/span>)/,
  `$1v${version}$2`,
);
writeFileSync(path.join(out, 'mission/index.html'), mission);
writeFileSync(path.join(out, 'privacy/index.html'), read('landing/privacy.html'));

for (const [from, to] of [
  ['docs/header.svg', 'mission/header.svg'],
  ['docs/guide.manifest.json', 'mission/guide.manifest.json'],
  ['landing/og.png', 'og.png'],
  ['landing/og-icon.png', 'og-icon.png'],
  ['landing/icon-512.png', 'icon-512.png'],
  ['landing/icon-192.png', 'icon-192.png'],
  ['landing/apple-touch-icon.png', 'apple-touch-icon.png'],
  ['landing/favicon-32.png', 'favicon-32.png'],
  ['landing/icon.svg', 'icon.svg'],
  ['landing/orbit.svg', 'orbit.svg'],
  ['landing/install.svg', 'install.svg'],
  ['landing/olympus-loader.svg', 'olympus-loader.svg'],
  ['landing/i18n.js', 'i18n.js'],
  ['landing/texugo.js', 'texugo.js'],
  ['landing/texugo-icon.svg', 'texugo-icon.svg'],
  ['landing/brain-data.js', 'brain-data.js'],
  ['landing/brain-sim.js', 'brain-sim.js'],
  ['landing/privacy-i18n.js', 'privacy-i18n.js'],
  ['landing/site.webmanifest', 'site.webmanifest'],
  ['public/releases.json', 'releases.json'],
  ['public/.well-known/security.txt', '.well-known/security.txt'],
]) {
  cpSync(path.join(root, from), path.join(out, to));
}

writeFileSync(
  path.join(out, 'robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: https://olympus.7badger.com/sitemap.xml\n`,
);
writeFileSync(
  path.join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://olympus.7badger.com/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n  <url><loc>https://olympus.7badger.com/mission/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>\n  <url><loc>https://olympus.7badger.com/privacy/</loc><lastmod>${today}</lastmod><changefreq>yearly</changefreq><priority>0.4</priority></url>\n</urlset>\n`,
);

cpSync(path.join(root, 'landing/screens'), path.join(out, 'screens'), { recursive: true });

const guideBytes = statSync(path.join(root, 'docs/guide.html')).size;
const bundle = buildDataBundle({ root, out: path.join(out, 'data') });
console.log(`build-site: dist-site ready — landing + ${Math.round(guideBytes / 1024)} KB mission · data ${bundle.json.bytes} B / gzip ${bundle.gzip.bytes} B / br ${bundle.brotli.bytes} B · v${version} · battery ${battery} · hygiene ${hygieneScore}`);
