# Design: "Bautabellen"

The visual world of LV Risk Check is the engineer's reference book (Schneider Bautabellen):
a bottle-green shell, black + green two-colour print on white, dense ruled tables, and thumb-index
tabs on the page edge. Red appears only where money is lost.

## Tokens

| Role | Value | Where |
|---|---|---|
| Green (shell, primary, step blocks) | `#1D4A3A` | config.toml, `GREEN` |
| Mid green (data series) | `#6E9A85` | `MID` |
| Light green (ranges, lost tenders) | `#CFDDD5` | `LIGHT` (bid_chart.py) |
| Tint (summary panel, inputs) | `#F1F5F2` | `TINT` |
| Ink (text, metric rules) | `#141A17` | `INK` |
| Muted text | `#56625C` (6.3:1 on white) | `MUTED` |
| Rules | `#D5DED8` | `RULE` |
| Red (money lost only) | `#B3261E` | `RED` |

Type: Barlow (text, 400/500/600) and Barlow Semi Condensed (headings and figures, 600/700),
self-hosted in `app/static/fonts` (SIL OFL, see `OFL.txt`). Matplotlib charts load the same files.

## Components

- **Step heading**: number in a green block, heading beside it, 3px green rule under the full width.
- **Thumb index**: fixed green tabs 1–4 on the right edge; hover or focus slides out the step name.
  Hidden below 900px.
- **Summary strip**: the only tinted panel; five key figures in green, separated by hairlines.
- **Metric cells**: no cards; a 2px ink rule on top, uppercase label, condensed figure.
- **Subsections (h3)**: a 1px rule above, no dividers between rounds.

The palette is defined in three places that must stay in sync: `.streamlit/config.toml`,
`app/main.py` (CSS and Plotly) and `app/bid_chart.py` (matplotlib).
