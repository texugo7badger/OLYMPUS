# OLYMPUS — Início rápido (pt-BR)

[English](README.md) · [Español](es.md)

1. Baixe o AppImage Linux x86_64 mais recente em [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) (arquivo `OLYMPUS-*.AppImage`).
2. Torne-o executável:

```bash
chmod +x OLYMPUS-*.AppImage
```

3. Execute o aplicativo:

```bash
./OLYMPUS-*.AppImage
```

4. Conecte um provedor no OpenCode (as chaves ficam em `~/.local/share/opencode/auth.json`, nunca no OLYMPUS):

```bash
olympus opencode
```

5. Dentro do OpenCode rode `/connect`, feche o OpenCode e abra o OLYMPUS. Pronto: o terminal Apollo abre sem projeto e você já pode declarar a intenção.

## Solução de problemas

- **Flags de Wayland/X11 e aviso do chrome-sandbox.** Se o AppImage não abrir no Wayland, tente `./OLYMPUS-*.AppImage --ozone-platform=wayland` (ou `--ozone-platform=x11`). Se o Chromium reclamar de `chrome-sandbox`, execute com `--no-sandbox` nessa execução; sem FUSE, use `./OLYMPUS-*.AppImage --appimage-extract-and-run`.
- **Projeto com `frame-ancestors 'none'` (o AIME é um) não pode ser embutido no iframe do preview.** Abra no navegador: inicie o servidor de desenvolvimento do projeto e use o link de abrir externamente no preview (ou acesse `http://127.0.0.1:<porta>`). O OLYMPUS não contorna a política de enquadramento do site.
- **Onde ficam as chaves dos provedores.** O OpenCode guarda as chaves localmente em `~/.local/share/opencode/auth.json`; o OLYMPUS nunca as recebe nem armazena. Fluxo exato: `olympus opencode` → `/connect` → feche o OpenCode → abra o OLYMPUS.
