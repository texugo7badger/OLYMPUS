# OLYMPUS static landing + mission — VPS deploy
#
# The public host is ONE: https://olympus.7badger.com
#   /          landing (presentation)
#   /mission/  the living guide (docs/guide.html)
#
# It joins the SHARED Traefik on the external `edge` network (the one behind
# 7badger.com). Do not start a second Traefik. The original 7badger.com site is
# a separate stack and is not touched.
#
# Requirements on the VPS:
#   - Docker Engine + Compose v2
#   - Traefik with entrypoints `web` and `websecure`, certresolver `letsencrypt`
#   - the external network `edge`
#
# Deploy:
#   git pull --ff-only
#   docker network inspect edge
#   docker compose -f deploy/olympus/docker-compose.yml up -d --build
#   docker compose -f deploy/olympus/docker-compose.yml ps
#   curl -fsS https://olympus.7badger.com/healthz
#   curl -fsS https://olympus.7badger.com/mission/ | head
#
# Cloudflare (zone 7badger.com; Hostinger is the registrar, Cloudflare is DNS):
#   - `olympus` proxied to the VPS (the wildcard/A record already in place)
#   - SSL/TLS mode: Full (strict)
#   - Always Use HTTPS, HSTS, min TLS 1.2/1.3, WAF managed rules, rate limit
#   - the origin must answer; a 522 means the VPS stack is down
#
# The Vercel project `olympus-guide` remains a static mirror at
# https://olympus-guide.vercel.app (no custom domain).
