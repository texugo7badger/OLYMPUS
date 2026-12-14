# 7badger Portfolio Security Baseline

Canonical rule set for every surface under `7badger.com` — apex, `www`,
`texugo`, `subalchemy`, `olympus`, and the dynamic VPS lane. Derived from the
2026-12-14 portfolio audit (SA-1…SA-9, BD-1…BD-5, TX-1…TX-3, APEX-1…APEX-6).
Every claim carries a tag: `[MEASURED]`, `[MEASURED-STATIC]`, `[TO-MEASURE]`,
`[DESIGN]`.

## Rules

1. **Host-only cookies.** Never set `Domain=7badger.com`. Every subdomain is
   same-site, and SameSite does not isolate subdomains; a weak subdomain or
   client preview must not be able to act on apex-scoped cookies. Use
   `HttpOnly; Secure; SameSite=Lax` (or stricter) on host-only cookies.
2. **Inbound Host/Origin guard on every local/LAN server.** Allowlist the
   `Host` header (localhost, LAN/private literals, `BASE_URL`, explicit
   extras, edge deployment hosts) → `421` otherwise. On `/api/*` reject
   foreign `Origin` (`403`), require same-origin `Origin` on state-changing
   methods, reject `Sec-Fetch-Site: cross-site`, and confine CORS `*` to
   public read-only routes (Stremio: `/manifest.json`, `/subtitles/*`,
   `/srt/*`). Escape hatch must be an explicit env flag (`SA_HOST_GUARD=0`).
   Reference implementations: `subalchemy` `src/security/inbound.ts` (v0.1.11)
   and this repo's `src/lib/auth.ts` (`isLocalHost` / `isLocalOrigin`).
3. **Downloads are verifiable.** Every download page and README shows the
   per-asset SHA-256 and a copy-paste verify command (`sha256sum -c`,
   `shasum -a 256 -c`, PowerShell `Get-FileHash`). No moving `:latest`; pin
   container references by digest (build-from-source is the honest fallback
   until a registry image is published). Signatures (minisign/sigstore) and
   SBOM attachment are the next step.
4. **One security contact, many mirrors.** `/.well-known/security.txt` (RFC
   9116) on the apex and every subdomain, `Contact: mailto:contato@7badger.com`;
   every `SECURITY.md` uses the same address. `security.txt` files expire
   well within a year and are refreshed before expiry.
5. **E-mail authentication on the apex.** SPF (exactly one TXT), DKIM for the
   real sender, DMARC `p=none` → `quarantine` → `reject` with `rua` reports;
   From domain aligned. Until a mailbox/provider is chosen, the measured state
   stays declared `[TO-MEASURE]` — never implied.
6. **Trusted proxy only.** `X-Forwarded-For/Proto/Host` are honoured only when
   the deployment edge is trusted (Vercel `VERCEL=1`, or `SA_TRUST_PROXY=1` /
   `TRUST_PROXY=1` + `TRUSTED_PROXIES` on VPS). The edge must overwrite, not
   append, client-supplied forwarded headers; app ports are never published.
7. **HSTS in sequence.** Per-host HSTS first; `includeSubDomains` on the apex
   only after a CNAME audit proves every subdomain is HTTPS-only; `preload`
   last. Client previews / dynamic lanes that run untrusted code move to a
   separate registrable domain.
8. **Weekly CNAME/orphan audit.** Every subdomain resolves to a target the
   owner still controls; removed projects lose their DNS record the same day.
   Tool: `node scripts/portfolio-security-probe.mjs`.
9. **Canonical links from the apex.** Donations/support and security contact
   are published canonically on the apex; READMEs/lændings link to the apex,
   not to raw payment handles, closing the phishing-clone gap.
10. **Evidence discipline.** No "running"/"fixed" claim without a probe or
    test output. Benchmarks carry a timestamp and command. Residual risks are
    documented honestly in each repo's security doc and never deleted.

## Surface status — 2026-12-14 `[MEASURED]`

| Surface | Headers/CSP | security.txt | Inbound guard | Notes |
| --- | --- | --- | --- | --- |
| `7badger.com` (Vercel) | CSP live after 2026-12-14 deploy `[MEASURED]` | 200 | n/a (static) | DMARC/SPF/MX absent; runbook + `deploy/email-dns.mjs` ready |
| `texugo.7badger.com` (Vercel) | CSP live after 2026-12-14 deploy `[MEASURED]` | 200 | n/a (static) | versions of private stacks removed from copy |
| `subalchemy.7badger.com` (Vercel) | CSP live `[MEASURED]` | 200 after v0.1.11 deploy | Host/Origin guard live in v0.1.11 (tests 437/0; foreign Origin 403 / absent Origin 403 / same-origin 200 measured) | `subalchemy.vercel.app` alias 200 via `SA_ALLOWED_HOSTS` |
| `olympus.7badger.com` (Vercel) | CSP + `frame-ancestors 'none'` live | 200 after deploy (`build-site.mjs` copies `public/.well-known/security.txt`) | local server guard fixed in `src/lib/auth.ts` (21 checks) | — |
| VPS dynamic lane / Traefik | `[TO-MEASURE]` | n/a | app trusts proxy only with `TRUST_PROXY=1` + CIDR | dashboard/socket/80-443 checklist in `7badger/docs/security.md` |

Full probe output (local, gitignored `reports/`): `reports/portfolio-security-2026-12-14/benchmarks-live.json` (pre-deploy) and `benchmarks-live-after.json` (post-deploy)
and the narrative `reports/portfolio-security-2026-12-14/REPORT.md`.
