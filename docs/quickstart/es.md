# OLYMPUS — Inicio rápido (es)

[English](README.md) · [Português (Brasil)](pt-BR.md)

1. Descarga el AppImage Linux x86_64 más reciente desde [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) (archivo `OLYMPUS-*.AppImage`).
2. Hazlo ejecutable:

```bash
chmod +x OLYMPUS-*.AppImage
```

3. Ejecuta la aplicación:

```bash
./OLYMPUS-*.AppImage
```

4. Conecta un proveedor en OpenCode (las claves viven en `~/.local/share/opencode/auth.json`, nunca en OLYMPUS):

```bash
olympus opencode
```

5. Dentro de OpenCode ejecuta `/connect`, cierra OpenCode y abre OLYMPUS. Listo: la terminal de Apollo se abre sin proyecto y puedes declarar la intención.

## Solución de problemas

- **Flags de Wayland/X11 y aviso de chrome-sandbox.** Si el AppImage no arranca en Wayland, prueba `./OLYMPUS-*.AppImage --ozone-platform=wayland` (o `--ozone-platform=x11`). Si Chromium muestra un error `chrome-sandbox`, ejecuta esa vez con `--no-sandbox`; si no hay FUSE, usa `./OLYMPUS-*.AppImage --appimage-extract-and-run`.
- **Un proyecto con `frame-ancestors 'none'` (AIME es uno) no se puede incrustar en el iframe del preview.** Ábrelo en el navegador: inicia el servidor de desarrollo del proyecto y usa el enlace de abrir externamente del preview (o entra en `http://127.0.0.1:<puerto>`). OLYMPUS no elude la política de encuadre del sitio.
- **Dónde viven las claves de proveedores.** OpenCode guarda las claves localmente en `~/.local/share/opencode/auth.json`; OLYMPUS nunca las recibe ni almacena. Flujo exacto: `olympus opencode` → `/connect` → cierra OpenCode → abre OLYMPUS.
