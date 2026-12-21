# OLYMPUS Quick Start

English quick start lives in the top of the [README](../../README.md#install).

Translations (commands stay untranslated; prose only):

- [Português (Brasil)](pt-BR.md)
- [Español](es.md)

## Troubleshooting

- **Wayland/X11 launch flags and the chrome-sandbox warning.** If the AppImage does not start on Wayland, try `./OLYMPUS-*.AppImage --ozone-platform=wayland` (or `--ozone-platform=x11`). If Chromium reports a `chrome-sandbox` SUID error, launch that run with `--no-sandbox`; if FUSE is unavailable, use `./OLYMPUS-*.AppImage --appimage-extract-and-run`.
- **A project that sets `frame-ancestors 'none'` (AIME is one) cannot be embedded in the preview iframe.** Open it in your browser instead: start the project's dev server and use the preview's open-externally link (or browse `http://127.0.0.1:<port>` directly). OLYMPUS does not bypass the site's framing policy.
- **Where provider keys live.** OpenCode keeps provider keys locally in `~/.local/share/opencode/auth.json`; OLYMPUS never receives or stores them. Connect with the exact flow: run `olympus opencode`, run `/connect` inside OpenCode, close OpenCode, then open OLYMPUS.
