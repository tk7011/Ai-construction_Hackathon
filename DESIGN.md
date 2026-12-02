# Design

## React app (`web/`): light analytics workspace

Soft cards on a pale canvas, ink type with large light-weight figures, and colour that carries meaning:
blue for money and the main series, green for what is handled or won, pink for losses and risk,
an orange-to-blue gradient for the single insight card (the biggest open risk, and the report).
Finish level set by the user's reference shot (light SaaS dashboard with 3D hatched funnel, dot charts,
hatched progress bars, glass AI prompt bar, gradient insight card).

| Role | Value |
|---|---|
| Canvas / frame / card | `#E6E6E8` / `#F4F4F5` / `#FCFCFC` |
| Line | `#E7E7EA` |
| Ink / muted | `#0C0C0E` / `#62656D` (5.8:1 on card) |
| Blue (money, main series) | `#2346F5`, soft `#DCE4FF` |
| Green (handled, won, ask) | `#189A43` / `#3CC46A`, soft `#C8EED5` |
| Pink (loss, risk, document) | `#E0367F`, soft `#FAD6E6` |
| Orange (brand mark, get quote) | `#F29A12`, soft `#FDE7C2` |

Type: Inter variable (opsz axis, self-hosted via `@fontsource-variable/inter`), figures at weight 400 with
tight tracking. Radii 34 (frame) / 24 (cards) / 12 (controls).

Components (`web/src/App.jsx`, `web/src/Charts.jsx`): black-pill step navigation, KPI cards with dot clusters,
3D funnel of € at risk through the checks, hatched breakdown bars, glass AI prompt bar with live model status
and job progress, gradient insight card, markup curve (blue area + pink step line), hatched competitor ranges,
dot-matrix tenders, striped profit steps, competitor-profile editor. Tokens live in `web/src/index.css`.

## Streamlit app (`app/`): "Bautabellen"

The engineer's reference book: bottle-green shell `#1D4A3A`, black + green print on white, red `#B3261E` only for
money lost, Barlow / Barlow Semi Condensed (self-hosted, `app/static/fonts`). Tokens in `.streamlit/config.toml`,
`app/main.py` and `app/bid_chart.py`.
