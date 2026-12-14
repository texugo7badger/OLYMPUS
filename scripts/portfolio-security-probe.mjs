#!/usr/bin/env node
/**
 * Portfolio security benchmark probe (7badger.com apex + subdomains).
 *
 * Read-only: HTTP GET/HEAD, DNS lookups and TLS handshakes on the owner's
 * public hosts. Emits JSON with [MEASURED] facts only; interpretation lives
 * in the report. Usage:
 *
 *   node scripts/portfolio-security-probe.mjs > report.json
 */

import dns from 'node:dns/promises';
import tls from 'node:tls';

const HOSTS = [
  'https://7badger.com',
  'https://www.7badger.com',
  'https://texugo.7badger.com',
  'https://subalchemy.7badger.com/en',
  'https://subalchemy.7badger.com/healthz',
  'https://olympus.7badger.com',
];

const HEADER_NAMES = [
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'access-control-allow-origin',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'cross-origin-embedder-policy',
  'server',
  'set-cookie',
  'location',
  'cache-control',
];

const DNS_SUBDOMAINS = ['www', 'olympus', 'subalchemy', 'texugo', 'aime', 'mirante', 'ssh'];

async function probeHost(url) {
  const out = { url };
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12_000) });
    out.status = res.status;
    const headers = {};
    for (const name of HEADER_NAMES) {
      const value = res.headers.get(name);
      if (value !== null) headers[name] = value;
    }
    out.headers = headers;
    const origin = new URL(url).origin;
    try {
      const sec = await fetch(`${origin}/.well-known/security.txt`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
      out.securityTxt = { status: sec.status, contentType: sec.headers.get('content-type') };
    } catch (error) {
      out.securityTxt = { error: String(error?.message ?? error) };
    }
  } catch (error) {
    out.error = String(error?.message ?? error);
  }
  return out;
}

function probeTls(hostname) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, timeout: 10_000 },
      () => {
        const cert = socket.getPeerCertificate();
        resolve({
          hostname,
          protocol: socket.getProtocol(),
          cipher: socket.getCipher()?.name,
          authorized: socket.authorized,
          authorizationError: socket.authorizationError || undefined,
          certSubject: cert?.subject?.CN ?? null,
          certIssuer: cert?.issuer?.O ?? cert?.issuer?.CN ?? null,
          certValidTo: cert?.valid_to ?? null,
          ms: Date.now() - started,
        });
        socket.end();
      },
    );
    socket.on('timeout', () => {
      resolve({ hostname, error: 'timeout' });
      socket.destroy();
    });
    socket.on('error', (error) => resolve({ hostname, error: String(error?.message ?? error) }));
  });
}

async function safe(promise) {
  try {
    return await promise;
  } catch (error) {
    return { error: error?.code || String(error?.message ?? error) };
  }
}

async function resolveViaDoh(name, type) {
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
      { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(10_000) },
    );
    const json = await res.json();
    return (json.Answer ?? []).map((a) => a.data);
  } catch (error) {
    return { error: error?.code || String(error?.message ?? error) };
  }
}

async function probeDns() {
  const zone = '7badger.com';
  const [ns, mx, txt, dmarc, caa, ds, cnameAudit] = await Promise.all([
    safe(dns.resolveNs(zone)),
    safe(dns.resolveMx(zone)),
    safe(dns.resolveTxt(zone)),
    safe(dns.resolveTxt(`_dmarc.${zone}`)),
    safe(dns.resolveCaa(zone)),
    resolveViaDoh(zone, 'DS'),
    Promise.all(
      DNS_SUBDOMAINS.map(async (name) => {
        const fqdn = `${name}.${zone}`;
        const [cname, a] = await Promise.all([safe(dns.resolveCname(fqdn)), safe(dns.resolve4(fqdn))]);
        return { name: fqdn, cname, a };
      }),
    ),
  ]);
  return { zone, ns, mx, txt, dmarc, caa, ds, subdomains: cnameAudit };
}

const now = new Date().toISOString();
const hosts = await Promise.all(HOSTS.map(probeHost));
const tlsResults = await Promise.all(
  [...new Set(HOSTS.map((u) => new URL(u).hostname))].map(probeTls),
);
const dnsResult = await probeDns();

const report = {
  schema: 'olympus.portfolio-security-benchmarks/v1',
  capturedAt: now,
  tag: 'MEASURED',
  method: 'Live read-only probes from the workspace: fetch (redirect manual), TLS handshake, DNS resolve. No exploitation.',
  hosts,
  tls: tlsResults,
  dns: dnsResult,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
