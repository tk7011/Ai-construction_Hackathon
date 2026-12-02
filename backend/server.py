"""LV Risk Check – HTTP API for the React frontend.

Wraps the same `core/` pipeline the Streamlit app uses; no logic lives here, only state and JSON.

Run from the repo root:
    python -m backend.server            # API on http://localhost:8000, serves web/dist if it was built
"""
from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import threading
import uuid
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from filelock import FileLock
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.ai_prices import classify_and_price, specialist_risks  # noqa: E402
from core.competitors import COLUMNS, MATERIALS, TEXT, features, history_rules, resolve, validate  # noqa: E402
from core.importer import SUPPORTED, load_any, load_project  # noqa: E402
from core.llm import LLM  # noqa: E402
from core.models import BoQ, Risk  # noqa: E402
from core.prices import PriceBook  # noqa: E402
from core.report import build_report  # noqa: E402
from core.rules_round1 import run_round1  # noqa: E402
from core.rules_round2 import r2_2_required_items, run_round2  # noqa: E402
from core.rules_round3 import DEFAULT_OWN_TRADES, find_missing, review_items, to_risks  # noqa: E402
from core.simulation import SimInput, open_risks_from, simulate  # noqa: E402
from core.triage import triage  # noqa: E402

PRIVATE_DIR = ROOT / "data" / "private"      # challenge LVs and priced GAEB files, git-ignored
DEMO_FILE = ROOT / "data" / "sample" / "LV_Demo_Erdarbeiten.pdf"
COMPETITORS_FILE = ROOT / "data" / "competitors.json"   # approved bidder profiles, shared with the Streamlit app
ROUNDS = ("spec", "r1", "r2", "r3")
TAGS = ("ask", "price_in", "document", "get_quote", "flag")


# ---------------------------------------------------------------------------------------------- state
@dataclass
class Session:
    boq: BoQ
    name: str
    inflation: float = 0.03
    csv: Optional[bytes] = None
    overrides: dict[str, float] = field(default_factory=dict)
    site_setup: bool = False
    own_trades: list[str] = field(default_factory=lambda: list(DEFAULT_OWN_TRADES))
    ai2: dict[str, dict] = field(default_factory=dict)          # AI trades / specialist flags / AI prices
    risks: dict[str, Optional[list[Risk]]] = field(default_factory=dict)
    llm_stats: Optional[dict] = None
    last_bid: Optional[dict] = None


SESSIONS: dict[str, Session] = {}


@lru_cache(maxsize=1)
def reference_prices():
    return PriceBook.from_folder(PRIVATE_DIR).refs if PRIVATE_DIR.exists() else []


def pricebook(s: Session) -> tuple[PriceBook, list[str]]:
    book = PriceBook(inflation=s.inflation)
    book.refs = reference_prices()
    problems: list[str] = []
    if s.csv:
        _, problems = book.load_csv(s.csv)
    book.overrides = dict(s.overrides)
    book.ai = {oz: (v["unit_price_eur"], v.get("price_reason", "")) for oz, v in s.ai2.items()
               if v.get("unit_price_eur")}
    return book, problems


def approve_all(risks: Optional[list[Risk]]) -> Optional[list[Risk]]:
    """Findings start approved (ticked), as in the Streamlit app: the estimator unticks to dismiss."""
    for r in risks or []:
        if r.status == "open":
            r.status = "approved"
    return risks


def start(boq: BoQ, name: str) -> str:
    sid = uuid.uuid4().hex
    s = Session(boq=boq, name=name)
    book, _ = pricebook(s)
    s.risks = {"spec": None, "r1": approve_all(run_round1(boq)), "r2": approve_all(run_round2(boq, book)),
               "r3": None}
    SESSIONS[sid] = s
    return sid


def get(sid: str) -> Session:
    if sid not in SESSIONS:
        raise HTTPException(404, "Session expired. Load the LV again.")
    return SESSIONS[sid]


def round2(s: Session, book: PriceBook) -> list[Risk]:
    """Round 2 findings, with the project-wide site-setup check added when it is switched on."""
    base = s.risks["r2"] or []
    if not s.site_setup:
        return base
    if "r2_site" not in s.risks:
        extra = r2_2_required_items(s.boq, book, check_site_setup=True)
        s.risks["r2_site"] = sorted(base + approve_all(extra), key=lambda r: -r.exposure_eur)
    return s.risks["r2_site"]


def active_rounds(s: Session, book: PriceBook) -> dict[str, list[Risk]]:
    return {"spec": s.risks.get("spec") or [], "r1": s.risks["r1"] or [], "r2": round2(s, book),
            "r3": s.risks.get("r3") or []}


def all_risks(s: Session, book: PriceBook) -> list[Risk]:
    return [r for rs in active_rounds(s, book).values() for r in rs]


# ------------------------------------------------------------------------------------------ payloads
def risk_json(r: Risk, key: str, i: int) -> dict:
    return {"id": f"{key}:{i}", "round": key, "rule": r.rule_id, "oz": r.oz, "title": r.title,
            "reason": r.reason, "cost": r.cost_if_happens_eur, "probability": r.probability,
            "exposure": r.exposure_eur, "tag": r.tag, "question": r.question, "status": r.status,
            "obvious": r.obvious}


def llm_for(provider: str, api_key: str | None, max_tokens: int = 4000) -> LLM:
    return LLM(provider=provider, api_key=api_key or None, max_tokens=max_tokens)


def state_json(sid: str, s: Session) -> dict:
    book, csv_problems = pricebook(s)
    tri = triage(s.boq, book)
    rounds = active_rounds(s, book)
    findings = {k: [risk_json(r, k, i) for i, r in enumerate(rs)] for k, rs in rounds.items()}
    active = [r for rs in rounds.values() for r in rs if r.status != "dismissed"]
    to_act = [r for r in active if r.tag != "flag"]

    burn, left = [], sum(r.exposure_eur for r in active)
    burn.append({"label": "LV as received", "value": round(left, 2), "ran": True})
    for key, label in (("spec", "Specialist check"), ("r1", "Round 1"), ("r2", "Round 2"), ("r3", "AI round")):
        ran = key in ("r1", "r2") or s.risks.get(key) is not None
        handled = sum(r.exposure_eur for r in rounds[key] if r.status == "approved" and r.tag != "flag")
        left = max(left - handled, 0.0)
        burn.append({"label": f"After {label}", "value": round(left, 2), "ran": ran})

    ai = s.ai2
    rows = tri["focus"] + tri["unpriced"]
    items = []
    for it in s.boq.items:
        items.append({"oz": it.oz, "short_text": it.short_text, "qty": it.qty, "unit": it.unit,
                      "type": it.item_type, "section": it.section, "long_text": it.long_text})
    return {
        "sid": sid,
        "lv": {"project": s.boq.project, "file": s.boq.source_file, "format": s.boq.source_format,
               "phase": s.boq.phase, "program": s.boq.program, "items": len(s.boq.items),
               "notes": len(s.boq.notes),
               "lump_sum": sum(1 for i in s.boq.items if i.item_type == "lump_sum"),
               "optional": sum(1 for i in s.boq.items if i.item_type == "optional")},
        "items": items,
        "notes": [{"path": " > ".join(n.section_path) or "LV level", "text": n.text[:2000]} for n in s.boq.notes],
        "settings": {"inflation": s.inflation, "site_setup": s.site_setup, "own_trades": s.own_trades,
                     "csv_rows_skipped": len(csv_problems), "own_prices": len(book.user) if s.csv else 0},
        "triage": {
            "total": tri["total_value"], "focus_count": len(tri["focus"]), "unpriced_count": len(tri["unpriced"]),
            "rows": [{"oz": v.item.oz, "short_text": v.item.short_text, "qty": v.item.qty, "unit": v.item.unit,
                      "unit_price": v.unit_price, "value": v.value, "source": v.source or "",
                      "confidence": v.confidence, "focus": v in tri["focus"],
                      "trade": ai.get(v.item.oz, {}).get("trade", ""),
                      "specialist": bool(ai.get(v.item.oz, {}).get("specialist"))} for v in rows],
            "ai_done": bool(ai),
        },
        "findings": findings,
        "ran": {k: (k in ("r1", "r2") or s.risks.get(k) is not None) for k in ROUNDS},
        "summary": {"exposure": round(sum(r.exposure_eur for r in active), 2), "to_act": len(to_act),
                    "questions": sum(1 for r in to_act if r.tag == "ask" and r.question)},
        "burn": burn,
        "llm_stats": s.llm_stats,
        "last_bid": s.last_bid,
    }


# ---------------------------------------------------------------------------------------------- app
app = FastAPI(title="LV Risk Check API")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])


@app.get("/api/samples")
def samples():
    names = []
    if PRIVATE_DIR.exists():
        names = sorted(p.name for p in PRIVATE_DIR.glob("*") if p.suffix.lower() in SUPPORTED)
    return {"demo": DEMO_FILE.exists(), "private": names,
            "project": PRIVATE_DIR.exists() and any(PRIVATE_DIR.glob("LV_*.pdf"))}


@app.post("/api/load/demo")
def load_demo():
    boq = load_any(DEMO_FILE)
    boq.source_file = DEMO_FILE.name
    sid = start(boq, DEMO_FILE.name)
    return state_json(sid, SESSIONS[sid])


@app.post("/api/load/sample/{name}")
def load_sample(name: str):
    if name == "__project__":
        boq = load_project(PRIVATE_DIR, "LV_*.pdf")
        sid = start(boq, "project-79-222")
        SESSIONS[sid].site_setup = True
        return state_json(sid, SESSIONS[sid])
    path = (PRIVATE_DIR / name).resolve()
    if path.parent != PRIVATE_DIR.resolve() or not path.exists():
        raise HTTPException(404, "Sample not found.")
    boq = load_any(path)
    boq.source_file = name
    sid = start(boq, name)
    return state_json(sid, SESSIONS[sid])


@app.post("/api/load/upload")
async def load_upload(file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in SUPPORTED:
        raise HTTPException(400, f"Format {suffix or '(none)'} not supported. Use GAEB (.X83/.D83 …) or PDF.")
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        tmp_path = Path(tmp.name)
    try:
        boq = load_any(tmp_path)
    except Exception as exc:
        raise HTTPException(422, f"Could not read the LV: {exc}") from exc
    finally:
        tmp_path.unlink(missing_ok=True)
    boq.source_file = file.filename or "upload"
    sid = start(boq, boq.source_file)
    return state_json(sid, SESSIONS[sid])


@app.get("/api/session/{sid}")
def session_state(sid: str):
    return state_json(sid, get(sid))


class FindingEdit(BaseModel):
    status: Optional[str] = None
    tag: Optional[str] = None
    probability: Optional[float] = None
    question: Optional[str] = None


@app.patch("/api/session/{sid}/finding/{fid}")
def edit_finding(sid: str, fid: str, edit: FindingEdit):
    s = get(sid)
    book, _ = pricebook(s)
    key, _, idx = fid.partition(":")
    rounds = active_rounds(s, book)
    if key not in rounds or not idx.isdigit() or int(idx) >= len(rounds[key]):
        raise HTTPException(404, "Finding not found.")
    r = rounds[key][int(idx)]
    if edit.status is not None:
        if edit.status not in ("open", "approved", "dismissed"):
            raise HTTPException(400, "status must be open, approved or dismissed")
        r.status = edit.status
    if edit.tag is not None:
        if edit.tag not in TAGS:
            raise HTTPException(400, f"tag must be one of {', '.join(TAGS)}")
        r.tag = edit.tag
    if edit.probability is not None:
        r.probability = min(max(float(edit.probability), 0.0), 1.0)
    if edit.question is not None:
        r.question = edit.question
    return state_json(sid, s)


class Settings(BaseModel):
    inflation: Optional[float] = None
    site_setup: Optional[bool] = None
    own_trades: Optional[list[str]] = None
    prices: Optional[dict[str, Optional[float]]] = None      # oz -> €/unit typed by the estimator (None clears)


@app.patch("/api/session/{sid}/settings")
def edit_settings(sid: str, body: Settings):
    s = get(sid)
    if body.inflation is not None:
        s.inflation = min(max(body.inflation, 0.0), 0.15)
    if body.site_setup is not None:
        s.site_setup = body.site_setup
    if body.own_trades is not None:
        s.own_trades = [t.strip() for t in body.own_trades if t.strip()]
    if body.prices:
        for oz, price in body.prices.items():
            if price is None:
                s.overrides.pop(oz, None)
            elif price >= 0:
                s.overrides[oz] = float(price)
    return state_json(sid, s)


@app.post("/api/session/{sid}/price-list")
async def price_list(sid: str, file: UploadFile = File(...)):
    s = get(sid)
    s.csv = await file.read()
    return state_json(sid, s)


class AIRequest(BaseModel):
    provider: str = "claude"
    api_key: Optional[str] = None


@app.post("/api/llm/status")
def llm_status(body: AIRequest):
    ok, msg = llm_for(body.provider, body.api_key).available()
    return {"ok": ok, "message": msg}


# AI steps take from seconds to minutes, so they run in a thread; the browser polls /api/jobs/{id}
JOBS: dict[str, dict] = {}


def start_job(sid: str, label: str, work) -> dict:
    job_id = uuid.uuid4().hex
    job = {"id": job_id, "sid": sid, "label": label, "progress": 0.0, "message": "Starting …", "done": False,
           "error": None}
    JOBS[job_id] = job

    def progress(fraction: float, text: str) -> None:
        job["progress"], job["message"] = max(0.0, min(float(fraction), 1.0)), text

    def run():
        try:
            work(progress)
            job["progress"], job["message"] = 1.0, "Done"
        except Exception as exc:  # shown to the estimator next to the button
            job["error"] = str(exc) or exc.__class__.__name__
        finally:
            job["done"] = True

    threading.Thread(target=run, daemon=True).start()
    return job


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(404, "Job not found.")
    job = JOBS[job_id]
    out = {k: v for k, v in job.items() if k != "sid"}
    if job["done"] and not job["error"] and job["sid"] in SESSIONS:
        out["state"] = state_json(job["sid"], SESSIONS[job["sid"]])
    return out


def ready_llm(body: AIRequest, max_tokens: int = 4000) -> LLM:
    llm = llm_for(body.provider, body.api_key, max_tokens=max_tokens)
    ok, msg = llm.available()
    if not ok:
        raise HTTPException(400, msg)
    return llm


@app.post("/api/session/{sid}/ai/prices")
def ai_prices(sid: str, body: AIRequest):
    s = get(sid)
    llm = ready_llm(body, max_tokens=8000)

    def work(progress):
        book, _ = pricebook(s)
        needs = {v.item.oz for v in triage(s.boq, book)["unpriced"]}
        s.ai2 = classify_and_price(s.boq, llm, needs, s.own_trades, progress=progress)
        book, _ = pricebook(s)
        tri = triage(s.boq, book)
        values = {oz: v.value for oz, v in tri["values_by_oz"].items() if v.value}
        s.risks["spec"] = approve_all(specialist_risks(s.boq, s.ai2, values))

    return start_job(sid, "AI prices", work)


@app.post("/api/session/{sid}/ai/round3")
def ai_round3(sid: str, body: AIRequest):
    s = get(sid)
    llm = ready_llm(body)

    def work(progress):
        book, _ = pricebook(s)
        review = review_items(s.boq, llm, s.own_trades, progress=lambda f, t: progress(f * 0.7, t))
        missing = find_missing(s.boq, llm, progress=lambda f, t: progress(0.7 + f * 0.3, t))
        tri = triage(s.boq, book)
        values = {oz: v.value for oz, v in tri["values_by_oz"].items() if v.value}
        s.risks["r3"] = approve_all(to_risks(s.boq, review, missing, values,
                                             existing=(s.risks["r1"] or []) + round2(s, book)))
        s.llm_stats = {"calls": llm.calls, "cache_hits": llm.cache_hits,
                       "tokens_in": llm.input_tokens, "tokens_out": llm.output_tokens}

    return start_job(sid, "AI check", work)


# ------------------------------------------------------------------------------------- competitors
COMPETITOR_PROMPT = """Convert estimator observations to draft bidder rules. Return {"rules":[...]}.
One object per bidder and condition. Supported columns: """ + ", ".join(COLUMNS) + """.
Use only applicable keys. region, trade, building_type and material are text;
material must be Holz, Beton, Stahl, Glas or Ziegel. value_from is inclusive, value_below exclusive (EUR).
min_share_pct is the share of items mentioning the material. markup_shift_pp shifts the typical
markup in percentage points. market_gap_pct scales the bid relative to the market. markup_sd_pp is spread.
bid_probability_pct is participation, never win rate. Keep comparisons to our bid in evidence for
manual review; there is no historical own-bid benchmark here. An aggressive bidder can be given an
illustrative negative shift; mark any assumed number explicitly in evidence. Quote the observation.
All percentages use percentage units. Leave unknown fields null."""

EXAMPLE_HISTORY = """tender,region,bidder,bid_eur,winner
School-01,Rosenheim,Müller Bau,970000,yes
School-01,Rosenheim,Schmidt GmbH,1030000,no
School-02,Rosenheim,Müller Bau,1940000,yes
School-02,Rosenheim,Schmidt GmbH,2060000,no
"""


def approved_profiles() -> list[dict]:
    return validate(json.loads(COMPETITORS_FILE.read_text(encoding="utf-8"))) if COMPETITORS_FILE.exists() else []


def profiles_json(rows: list[dict]) -> dict:
    names = list({r["name"].casefold(): r["name"] for r in rows}.values())
    return {"rules": rows, "names": names, "columns": list(COLUMNS), "text": sorted(TEXT),
            "materials": list(MATERIALS)}


@app.get("/api/competitors")
def competitors():
    return profiles_json(approved_profiles())


class Profiles(BaseModel):
    rules: list[dict]
    baseline: list[dict]


@app.put("/api/competitors")
def save_competitors(body: Profiles):
    """Approve and save the table. Refuses when someone else saved in between (baseline check)."""
    try:
        cleaned = validate(body.rules)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    COMPETITORS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with FileLock(str(COMPETITORS_FILE) + ".lock", timeout=5):
        if approved_profiles() != validate(body.baseline):
            raise HTTPException(409, "Profiles changed in another session. Reload approved profiles before saving.")
        with tempfile.NamedTemporaryFile(dir=COMPETITORS_FILE.parent, delete=False, mode="w", encoding="utf-8") as f:
            json.dump(cleaned, f, ensure_ascii=False, indent=2)
        try:
            os.replace(f.name, COMPETITORS_FILE)
        finally:
            Path(f.name).unlink(missing_ok=True)
    return profiles_json(cleaned)


class Observation(AIRequest):
    note: str


@app.post("/api/competitors/interpret")
def interpret_observation(body: Observation):
    """AI turns a free-text observation into draft rules (not saved until approved)."""
    if not body.note.strip():
        raise HTTPException(400, "Write an observation first.")
    llm = ready_llm(body)
    try:
        draft = llm.ask_json(COMPETITOR_PROMPT, body.note)
        if not isinstance(draft, dict) or not isinstance(draft.get("rules"), list) or not draft["rules"]:
            raise ValueError("The model did not return any rules.")
        rules = validate(draft["rules"])
    except Exception as exc:
        raise HTTPException(502, f"Could not interpret the observation: {exc}") from exc
    for r in rules:
        r["evidence"] = body.note + " | " + r["evidence"]
    return {"rules": rules}


@app.post("/api/competitors/history")
async def summarize_history(file: UploadFile = File(...)):
    """Past tender results (CSV) → one draft rule per bidder and region (market gap vs the tender median)."""
    try:
        rules = history_rules((await file.read()).decode("utf-8-sig"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"rules": rules}


@app.get("/api/competitors/example.csv")
def example_history():
    return StreamingResponse(io.BytesIO(EXAMPLE_HISTORY.encode("utf-8")), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="tender_history.csv"'})


class BidParams(BaseModel):
    direct: Optional[float] = None
    bgk: float = 0.10
    agk: float = 0.08
    n_competitors: int = 5
    award_rule: str = "lowest"
    competitor_markup: float = 0.05
    spread: float = 0.05
    min_margin: float = 0.01
    material: float = 0.0
    region: str = ""
    building_type: str = ""
    bidders: list[str] = []              # approved bidder names taking part in this tender


def histogram(values: np.ndarray, bins: int = 48) -> dict:
    values = values[np.isfinite(values)]
    if values.size == 0:
        return {"edges": [], "counts": []}
    lo, hi = np.percentile(values, [0.5, 99.5])
    counts, edges = np.histogram(np.clip(values, lo, hi), bins=bins, range=(lo, hi))
    return {"edges": [round(float(e), 2) for e in edges], "counts": counts.tolist()}


@app.post("/api/session/{sid}/simulate")
def run_simulation(sid: str, p: BidParams):
    s = get(sid)
    book, _ = pricebook(s)
    lv_value = triage(s.boq, book)["total_value"]
    risks = all_risks(s, book)
    priced_in, open_list = open_risks_from(risks)
    # Without own direct costs: estimate them backwards from the LV value at market prices
    # (market price ≈ direct × (1 + BGK + AGK + W&G), with a typical W&G of 5 %)
    default_direct = round((lv_value / (1 + p.bgk + p.agk + 0.05)) if lv_value else 100_000.0, -2)
    direct = p.direct if p.direct is not None else default_direct
    cost = direct * (1 + p.bgk + p.agk)
    if p.award_rule not in ("lowest", "second_lowest"):
        raise HTTPException(400, "award_rule must be lowest or second_lowest")
    n_comp = max(1, min(p.n_competitors, 12))
    selected = p.bidders[:n_comp]
    project = features(s.boq, lv_value, p.region, p.building_type)
    bidders = resolve(approved_profiles(), project, selected, p.competitor_markup, 0.02) if selected else []
    inp = SimInput(bidders=bidders, cost_estimate=cost, n_competitors=n_comp,
                   competitor_markup_mean=p.competitor_markup, estimating_error_sd=p.spread,
                   min_margin=p.min_margin, award_rule=p.award_rule, priced_in_eur=priced_in,
                   open_risks=open_list, material_change=p.material)
    res = simulate(inp)
    summ = res.summary(cost, priced_in)
    s.last_bid = {**summ, "priced_in": priced_in, "open_risks": len(open_list), "cost": cost}

    won = np.asarray(res.best_wins, dtype=bool)
    profit = np.asarray(res.best_profit, dtype=float)
    return {
        "summary": {**summ, "priced_in": priced_in, "open_risks": len(open_list), "cost": cost,
                    "direct": direct, "default_direct": default_direct, "lv_value": lv_value,
                    "runs": inp.runs, "wins": int(won.sum())},
        "curve": {"markups": [float(m) for m in res.markups], "win_prob": [float(x) for x in res.win_prob],
                  "expected_profit": [float(x) for x in res.expected_profit]},
        "competitors": sorted([{"name": e.name, "p10": e.percentiles[0], "p50": e.percentiles[1],
                                "p90": e.percentiles[2]} for e in res.bid_estimates if e.percentiles],
                              key=lambda e: e["p50"]),
        "tenders": {**histogram(np.asarray(res.decisive_bid, dtype=float)), "our_bid": res.best_bid},
        "profit": histogram(profit[won]) if won.any() else {"edges": [], "counts": []},
        "bidders": [{"name": n, "markup": m, "spread": sd, "participation": pr, "market_gap": g}
                    for n, m, sd, pr, g in bidders],
        "loss_shares": res.loss_shares,
    }


@app.get("/api/session/{sid}/report.xlsx")
def report(sid: str, deadline: Optional[str] = None):
    s = get(sid)
    book, _ = pricebook(s)
    when = date.fromisoformat(deadline) if deadline else None
    data = build_report(s.boq, all_risks(s, book), s.last_bid, when)
    name = f"Risk_report_{Path(s.name).stem}.xlsx"
    return StreamingResponse(io.BytesIO(data), headers={"Content-Disposition": f'attachment; filename="{name}"'},
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


# The built frontend (cd web && npm run build) is served from the same port
DIST = ROOT / "web" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")
    if (DIST / "fonts").exists():
        app.mount("/fonts", StaticFiles(directory=DIST / "fonts"), name="fonts")

    @app.get("/{path:path}")
    def spa(path: str):
        return FileResponse(DIST / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", 8000)))
