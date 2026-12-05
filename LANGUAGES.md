# Languages — eight voices

![Eight languages](public/diagrams/languages.svg)

OLYMPUS ships **eight locales**. The Settings selector applies instantly to
the app chrome, the terminal, the build queue, the projects, the reference
catalog, the Pattern Studio and the gods' replies. Missing keys fall back to
English, so a partial dictionary never renders blank.

| Locale | Native | English | Speech | Coverage |
|---|---|---|---|---|
| `en` | English | English | `en-US` | core + projects + studio + mobile |
| `pt-BR` | Português | Portuguese | `pt-BR` | core + projects + studio + mobile |
| `es` | Español | Spanish | `es-ES` | core + projects + studio + mobile |
| `fr` | Français | French | `fr-FR` | core + projects + studio + mobile |
| `de` | Deutsch | German | `de-DE` | core + projects + studio + mobile |
| `ja` | 日本語 | Japanese | `ja-JP` | core + projects + studio + mobile |
| `zh` | 中文 | Chinese | `zh-CN` | core + projects + studio + mobile |
| `ar` | العربية | Arabic | `ar-SA` | **desktop core 332/332, RTL**; mobile falls back to English and is reported |

## Arabic and RTL

Arabic is a first-class **RTL** locale: `dir="rtl"` flips the shell, Settings
persists the choice, the same language drives the chat prompt, and code/paths
stay LTR. The desktop core is complete (332/332). The mobile companion does
not claim Arabic yet — it falls back to English and the audit says so instead
of rendering a half-translated screen.

## What localizes

- **Chrome** — menus, status bar, dialogs, toasts, errors.
- **Terminal** — prompts, system lines, plan/todo labels, permission cards.
- **Projects** — brief, status, parked cause, next parts, docs.
- **Studio** — build queue, reference categories, design direction.
- **Gods** — names and domains (*Apolo, Atena, Hefesto, Perséfone* in
  Português; *アポロン, アテナ* in 日本語).
- **Voice** — the matching speech locale for TTS/STT.
- **Mobile** — the companion (`/m`) and the mobile studio (`/m/studio`) are
  complete in seven locales; Arabic falls back to English and is reported
  honestly. The phone adopts the desktop's language on boot and only changes
  it when the user picks one.
- **God character** — epithet and tone for all ten gods in all eight locales
  (`src/lib/god-personas.ts`), injected into the studio prompt.
- **Creative mode** — progress, queue, ring, feed and the explain answers in
  the seven complete locales; the loader label too.
- **README** — eight complete pages with the same 23 sections, plus localized
  `screens-<lang>.svg` and `guide-<lang>.svg` stamped with the current
  version. `docs:check` D-12/D-13 gate the parity and the stamp.

## Adding a locale

1. Add the id/native/speech row to `LANGUAGES` in `src/lib/i18n.ts`.
2. Fill the dictionary (or leave keys out — English is the fallback).
3. Add the god names/domains in `src/lib/god-names.ts`.
4. Add `README.<code>.md` + `scripts/readme-i18n/<code>.json` and run
   `node scripts/generate-readmes.mjs` (it writes the localized screens/guide
   SVGs and stamps the version).
5. The selector picks it up automatically; no build step.

## Honest limits

- Coverage is strongest in English and Português; the other six are complete
  on the core surfaces and fall back on the long tail.
- Arabic mobile is an explicit English fallback, not a translated surface.
- The model receives the language in the prompt; it may still answer in
  another language if the task demands it.
