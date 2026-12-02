# LV Risk Check

Contractor-side tool (TUM.ai Construction Hackathon, Challenge A). An estimator uploads a received LV and gets,
before bidding: errors and risks in three approval rounds, a € value and an action per risk, a bid simulation,
and a downloadable risk report.

## Run (new React app)
Needs Python 3.11+ and Node 20+.
```bash
pip install -r requirements.txt
cd web && npm install && npm run build && cd ..
python -m backend.server          # open http://localhost:8000 and click "Try the demo LV"
```
For frontend work, run `python -m backend.server` and, in a second terminal, `cd web && npm run dev`
(http://localhost:5173, forwards `/api` to the backend).

Put the challenge files (GAEB .X83/.D86, PDFs) into `data/private/` (git-ignored) to get real reference prices
and the private samples.

## Run (original Streamlit app)
```bash
streamlit run app/main.py
```

Round 3 needs a model: set `ANTHROPIC_API_KEY` (or paste it in the app), or run Ollama locally.
Model: `LV_CLAUDE_MODEL` (default claude-haiku-5-5) / `LV_OLLAMA_MODEL` (default qwen2.5:7b).
AI answers are cached in `data/cache/llm/`, so re-runs are free and instant.

## Structure
| Part | Where |
|---|---|
| Pipeline (all logic) | `core/` |
| HTTP API around the pipeline | `backend/server.py` (FastAPI) |
| React frontend | `web/` (Vite + React, hand-drawn SVG charts) |
| Original Streamlit UI | `app/` |
| Product and design notes | `PRODUCT.md`, `DESIGN.md` |

## Pipeline
| Step | Module | How |
|---|---|---|
| Import GAEB XML / GAEB 90 / PDF | `core/gaeb_xml.py`, `core/gaeb90.py`, `core/pdf_lv.py`, `core/importer.py` | code |
| Reference prices (408 real awarded prices from .D86) | `core/prices.py` | code |
| Triage (items carrying 80 % of value) | `core/triage.py` | code |
| Round 1: units, quantities, duplicates, numbering, blanks | `core/rules_round1.py` + `core/lookups.py` | code |
| Round 2: missing items/specs, open lump sums, contradictions, € | `core/rules_round2.py` | code |
| Round 3: unclear text, specialist trades, missing work | `core/rules_round3.py`, `core/llm.py` | LLM (Claude or local) |
| Bid simulation: win chance + expected profit per markup | `core/simulation.py` | Monte Carlo |
| Risk report (Excel) | `core/report.py` | code |

€ at risk = probability × cost if it happens. Tags: ask / price_in / document / get_quote / flag.

## Tests
`python -m tests.test_round2` – planted-error LV, every round-2 rule must fire.
