# OLYMPUS landing + mission — static, unprivileged, read-only.
# Build context: repository root (see deploy/olympus/docker-compose.yml).
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY landing/nginx.conf /etc/nginx/conf.d/default.conf
COPY landing/index.html /usr/share/nginx/html/index.html
COPY docs/guide.html /usr/share/nginx/html/mission/index.html
COPY docs/header.svg /usr/share/nginx/html/mission/header.svg

EXPOSE 8080
