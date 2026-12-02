# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary audience for now: recruiters, interviewers and hackathon judges who see LV Risk Check as a portfolio piece and must grasp it within about 30 seconds while it still works end to end. The workflow it demonstrates belongs to a contractor-side estimator (Kalkulator) at a German construction firm who has received a tender's bill of quantities (LV) and must decide, before bidding, what is wrong or risky in it and at what price to bid.

## Product Purpose
Turn a received LV (GAEB XML, GAEB 90 or PDF) into a pre-bid decision: errors and risks found in three approval rounds, a € exposure and an action per risk, a Monte Carlo bid simulation, and a downloadable Excel risk report. Built at the TUM.ai Construction Hackathon (Nov 2026, BBIV challenge).

## Positioning
It prices risk instead of just listing it: every finding carries probability × cost in €, the estimator approves or dismisses it, and the remaining open risks flow into a bidding simulation (Friedman-style competitor model) that recommends a markup and shows the winner's curse.

## Operating Context
Runs locally (Streamlit today, React + FastAPI in progress). Plain-code rules, prices and simulation run on the machine; LV text goes to the Claude API only when an AI button is clicked, and can be swapped for a local Ollama model. Demo data: `data/sample/LV_Demo_Erdarbeiten.pdf`.

## Capabilities and Constraints
- Being rebuilt as a React web frontend on a FastAPI wrapper around the existing Python `core/` (Dec 2026); the Streamlit app stays as a fallback until the new UI covers everything.
- The 4-step flow stays: Step 1 Prices and triage → Step 2 Checks (rounds 1–3) → Step 3 Bid decision → Step 4 Risk report.
- Charts: matplotlib (`app/bid_chart.py`) and Plotly in `app/main.py`.

## Evidence on Hand
Real reference prices (408 awarded prices from .D86 files, kept private), one demo LV, the hackathon itself. No customers, users or benchmark results; do not invent any.

## Product Principles
- Every risk is a number in €, never just a warning.
- The estimator decides; AI suggests and is labelled.
- Honest about data: say what runs locally and what goes to an API.
