# Design

## React app (`web/`): "Floodlit site"

A construction site at night under floodlights. Near-black ground, warm floodlight-white text,
high-visibility lime for what needs action, orange for money priced in or at stake, red only for money lost.
Inspiration for the finish level: dark dashboards with big rounded panels, pill controls, condensed display type,
dot-matrix and hatched charts.

| Role | Value |
|---|---|
| Ground | `#0E0F11` |
| Panel / raised | `#17191C` / `#1F2226` |
| Line | `#2B2F34` |
| Text / muted | `#F1EEE6` / `#A3A7AD` (7.4:1 on panel) |
| High-vis lime (actions, € at risk) | `#D4F34A` on ink `#141709` |
| Orange (price in, biggest risk) | `#FF8A3D` |
| Red (money lost) | `#FF5F52` |

Type: Archivo variable (wdth axis, self-hosted via `@fontsource-variable/archivo`). Display = 72 % width,
800 weight, uppercase; figures = 80 % width, 800. Radii 26 / 18 / pill.

Components: step pills with counts, KPI strip with one lime hero, the one glowing "danger" card for the biggest
open risk, AI bar for the model steps, hand-drawn SVG charts in `web/src/Charts.jsx` (burn-down bars,
markup curve, competitor range pills, dot-matrix tenders, hatched loss bars). All tokens live in `web/src/index.css`.

## Streamlit app (`app/`): "Bautabellen"

The engineer's reference book: bottle-green shell `#1D4A3A`, black + green print on white, red `#B3261E` only for
money lost, Barlow / Barlow Semi Condensed (self-hosted, `app/static/fonts`). Tokens in `.streamlit/config.toml`,
`app/main.py` and `app/bid_chart.py`.
