# Common Rules — Portfolio Security Baseline (7badger.com)

> Applies to every project under the `7badger.com` portfolio and to OLYMPUS
> itself. Canonical document: `docs/PORTFOLIO-SECURITY.md` at the repo root.

- **Host-only cookies:** never `Domain=7badger.com`; use `HttpOnly; Secure;
  SameSite=Lax` (or stricter) host-only cookies.
- **Inbound guard:** local/LAN servers validate `Host` against an allowlist
  (421 otherwise), reject foreign `Origin` on `/api/*`, require same-origin
  `Origin` on state-changing `/api/*`, and confine CORS `*` to public
  read-only routes. Escape hatch is an explicit env flag only.
- **Verifiable downloads:** per-asset SHA-256 + copy-paste verify command on
  every download surface; no mutable `:latest`; pin images by digest or build
  from source.
- **security.txt everywhere:** apex + every subdomain point to
  `contato@7badger.com`; every SECURITY.md uses the same address.
- **E-mail auth:** SPF (one TXT) + DKIM + DMARC (`p=none` → `quarantine` →
  `reject`); measured absence is declared, never implied.
- **Trusted proxy only:** forwarded headers count only behind Vercel or an
  explicit trusted proxy allowlist; edge overwrites them; app ports stay
  private.
- **HSTS sequencing:** per-host first; `includeSubDomains` on the apex only
  after every subdomain is proven HTTPS; `preload` last.
- **Orphan CNAME audit weekly** (`scripts/portfolio-security-probe.mjs`).
- **Canonical apex links** for donations/support/security contact.
- **Evidence discipline:** every claim probe-verified and tagged `MEASURED`,
  `MEASURED-STATIC`, `TO-MEASURE` or `DESIGN`; residual ledgers are extended,
  never deleted. External acts (push/deploy/DNS/release) need explicit human
  approval.
