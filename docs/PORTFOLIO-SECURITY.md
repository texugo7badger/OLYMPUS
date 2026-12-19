# 7badger Portfolio Security Baseline

Security rules for OLYMPUS and independently hosted portfolio surfaces.
Private host inventories and local measurements are kept outside the public
repository. Evidence is labeled `[MEASURED]`, `[MEASURED-STATIC]`,
`[TO-MEASURE]`, or `[DESIGN]`.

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
   intentionally public read-only routes. Refer to this repo's
   `src/lib/auth.ts` (`isLocalHost` / `isLocalOrigin`).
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
   the deployment edge is trusted. The edge must overwrite, not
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

## Surface status

Live state is `[TO-MEASURE]` until checked. Authorized users can configure
additional targets locally for `scripts/portfolio-security-probe.mjs`; its
results and per-project inventories remain private unless explicitly reviewed
for publication.
