# @umbra/ui

What ReeF looks like, for the web and the phone alike. No React here: each app draws with its own
pieces (`apps/web/components`, `apps/mobile/components/kit`) from the same colours, signs and measures.
The rules behind them are D-29 and D-30 in [`CLAUDE.md`](../../CLAUDE.md).

| Import | What it is |
|---|---|
| `@umbra/ui/tones` | One colour for each job (Send, Cash out…), and somebody's own colour, from their address. |
| `@umbra/ui/big-type` | How wide each letter of the brand type is, so an amount or a word is set as large as its space allows without measuring the page first. |
| `@umbra/ui/glyphs` | The signs, each one stroke on a 24 by 24 square. |
| `@umbra/ui/claim-art` | A money link's cards, drawn as SVG from outlines. |
| `@umbra/ui/post-text` | What is in somebody's words: links, people, a quoted post. |
| `@umbra/ui/theme.css` | The web's Tailwind v4 theme: its colours in light and in dark. |
| `@umbra/ui` | The older tokens (spacing, radius, shadows), which the phone's Google-era screens still use. |
