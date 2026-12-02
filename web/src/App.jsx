import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api.js'
import { BurnDown, CompetitorRanges, MarkupCurve, ProfitBars, TenderDots, ValueStrip } from './Charts.jsx'
import { eur, num, pct, signedPct } from './format.js'

const STEPS = [
  { key: 'prices', n: 1, label: 'Prices' },
  { key: 'checks', n: 2, label: 'Checks' },
  { key: 'bid', n: 3, label: 'Bid' },
  { key: 'report', n: 4, label: 'Report' },
]
const ROUND_NAMES = { spec: 'Specialist work', r1: 'Round 1 · Simple checks', r2: 'Round 2 · Completeness', r3: 'Round 3 · AI check' }
const TAGS = [['ask', 'Ask'], ['price_in', 'Price in'], ['document', 'Document'], ['get_quote', 'Get quote'], ['flag', 'Flag']]
const DEFAULT_BID = { bgk: 0.10, agk: 0.08, n_competitors: 5, award_rule: 'lowest', competitor_markup: 0.05, spread: 0.05, min_margin: 0.01, material: 0 }

/* --------------------------------------------------------------------------------------------- icons */
const Icon = ({ d, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const I = {
  download: <><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
  upload: <><path d="M12 20V9" /><path d="m7 14 5-5 5 5" /><path d="M5 4h14" /></>,
  file: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></>,
  spark: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" /></>,
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  x: <><path d="M6 6l12 12M18 6 6 18" /></>,
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 19V3h4.5v11.5H15V19z" fill="#0E0F11" /><circle cx="17" cy="6" r="3" fill="#FF8A3D" /></svg>
      </span>
      <div><b>LV Risk Check</b><small>Pre-bid risk for contractors</small></div>
    </div>
  )
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className="toggle" title={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </label>
  )
}

function Range({ label, value, min, max, step, onChange, format }) {
  const p = `${((value - min) / (max - min)) * 100}%`
  return (
    <label className="range">
      <span className="top-line"><span className="muted">{label}</span><b>{format(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} style={{ '--p': p }}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

/* ------------------------------------------------------------------------------------------- start */
function Start({ onLoaded, setError }) {
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [samples, setSamples] = useState(null)
  const input = useRef()
  useEffect(() => { api.samples().then(setSamples).catch(() => {}) }, [])
  const run = async (fn) => {
    setBusy(true); setError(null)
    try { onLoaded(await fn()) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const take = (file) => file && run(() => api.loadUpload(file))
  return (
    <div className="start">
      <div className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}>
        <h1 className="display">Drop an LV.<br />See the € at risk.</h1>
        <p className="muted" style={{ margin: 0, maxWidth: '48ch' }}>
          GAEB XML, GAEB 90 or PDF. Rules, prices and the bid simulation run on this computer; LV text only goes to an AI model when you start the AI check.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => input.current.click()} disabled={busy}>
            {busy ? <span className="spin" /> : <Icon d={I.upload} />} Upload LV
          </button>
          {samples?.demo && <button className="btn ghost" onClick={() => run(api.loadDemo)} disabled={busy}>Try the demo LV <Icon d={I.arrow} /></button>}
          {samples?.project && <button className="btn ghost" onClick={() => run(() => api.loadSample('__project__'))} disabled={busy}>Demo project 79-222</button>}
        </div>
        {samples?.private?.length > 0 && (
          <select className="input" style={{ maxWidth: 360 }} defaultValue="" onChange={(e) => e.target.value && run(() => api.loadSample(e.target.value))}>
            <option value="">…or pick a private sample</option>
            {samples.private.map((n) => <option key={n}>{n}</option>)}
          </select>
        )}
        <input ref={input} type="file" hidden accept=".x81,.x82,.x83,.x84,.x86,.d81,.d82,.d83,.d84,.d86,.pdf,.xml"
          onChange={(e) => take(e.target.files[0])} />
      </div>
      <ol className="start-steps">
        {[['Prices and triage', 'Reference prices and the few items that carry 80 % of the value'],
          ['Checks', 'Three rounds of findings, each priced as probability × cost in €'],
          ['Bid decision', '10,000 simulated tenders: chance of winning against markup'],
          ['Risk report', 'Excel with every finding, its action and the questions to the client']].map(([t, d], i) => (
          <li key={t}><i>{i + 1}</i><div><b>{t}</b><span>{d}</span></div></li>
        ))}
      </ol>
    </div>
  )
}

/* -------------------------------------------------------------------------------------------- KPIs */
function Kpis({ data, sim }) {
  const s = sim?.summary
  return (
    <section className="kpis" aria-label="Summary">
      <div className="kpi hero">
        <div className="label">€ at risk in this LV</div>
        <div className="v big">{eur(data.summary.exposure)}</div>
        <div className="sub">{data.summary.to_act} findings to act on · {data.summary.questions} questions to the client</div>
      </div>
      <div className="kpi"><div className="label">Recommended bid</div><div className="v big">{s ? eur(s.bid) : '–'}</div>
        <div className="sub">{s ? `markup ${signedPct(s.markup)}` : 'simulating…'}</div></div>
      <div className="kpi"><div className="label">Chance of winning</div><div className="v big">{s ? pct(s.win_prob) : '–'}</div>
        <div className="sub">{s ? `${num(s.runs)} simulated tenders` : ''}</div></div>
      <div className="kpi"><div className="label">Wins that lose money</div><div className={`v big ${s?.loss_if_win_prob > 0.25 ? 'loss' : ''}`}>{s ? pct(s.loss_if_win_prob) : '–'}</div>
        <div className="sub">winner's curse</div></div>
      <div className="kpi"><div className="label">LV value</div><div className="v big">{eur(data.triage.total)}</div>
        <div className="sub">{data.lv.items} items · {data.triage.unpriced_count} without price</div></div>
    </section>
  )
}

/* ------------------------------------------------------------------------------------------ AI bar */
function AiBar({ ai, setAi, onRun, busy, title, hint, cta }) {
  return (
    <div className="ai-bar">
      <div className="row"><Icon d={I.spark} /><b>{title}</b><span className="note">{hint}</span></div>
      <div className="row">
        <div className="seg" role="group" aria-label="Model">
          {[['claude', 'Claude API'], ['ollama', 'Local (Ollama)']].map(([k, l]) => (
            <button key={k} aria-pressed={ai.provider === k} onClick={() => setAi({ ...ai, provider: k })}>{l}</button>
          ))}
        </div>
        {ai.provider === 'claude' && (
          <input className="input" type="password" placeholder="Anthropic API key (or set ANTHROPIC_API_KEY)" value={ai.api_key}
            onChange={(e) => setAi({ ...ai, api_key: e.target.value })} aria-label="Anthropic API key" />
        )}
        <button className="btn small" onClick={onRun} disabled={busy}>{busy ? <span className="spin" /> : <Icon d={I.spark} size={16} />} {busy ? 'Running…' : cta}</button>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------------------- step 1 */
function StepPrices({ data, update, ai, setAi, runAi, aiBusy }) {
  const [draft, setDraft] = useState({})
  const t = data.triage
  const save = (oz) => {
    if (!(oz in draft)) return
    const v = draft[oz] === '' ? null : Number(draft[oz])
    setDraft(({ [oz]: _, ...rest }) => rest)
    if (v === null || !Number.isNaN(v)) update({ prices: { [oz]: v } })
  }
  return (
    <div className="grid">
      <div className="grid cols cols-2-1">
        <section className="panel">
          <div className="panel-head"><h2 className="display">Where the money is</h2><span className="aside">{t.focus_count} of {data.lv.items} items carry 80 % of the value</span></div>
          <ValueStrip rows={t.rows} total={t.total} />
        </section>
        <section className="panel grid" style={{ alignContent: 'start' }}>
          <Range label="Construction price increase per year" value={data.settings.inflation} min={0} max={0.15} step={0.005}
            format={(v) => `${num(v * 100, 1)} %`} onChange={(v) => update({ inflation: v })} />
          <p className="note" style={{ margin: 0 }}>Lifts old reference prices to today. Check the Destatis Baupreisindex.</p>
          <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Toggle checked={data.settings.site_setup} onChange={(v) => update({ site_setup: v })} label="Check project-wide site setup" />
            <span>Check project-wide site setup</span>
          </label>
        </section>
      </div>
      <section className="panel">
        <div className="panel-head"><h2 className="display">Check and enter prices</h2>
          <span className="aside">Type your own €/unit where a price is missing or wrong. Your price beats every other source.</span></div>
        <div className="table-wrap"><table>
          <thead><tr><th>OZ</th><th>Short text</th><th className="n">Qty</th><th>Unit</th><th className="n">€/unit</th><th className="n">Value</th><th>Price source</th><th>Match</th>{t.ai_done && <th>Trade</th>}</tr></thead>
          <tbody>{t.rows.map((r) => (
            <tr key={r.oz}>
              <td className="mono">{r.oz}</td><td>{r.short_text}</td><td className="n">{num(r.qty, r.qty % 1 ? 2 : 0)}</td><td>{r.unit}</td>
              <td className="n"><input className="input price-input" inputMode="decimal" aria-label={`€ per unit for ${r.oz}`}
                value={r.oz in draft ? draft[r.oz] : (r.unit_price ?? '')} placeholder="enter"
                onChange={(e) => setDraft({ ...draft, [r.oz]: e.target.value })} onBlur={() => save(r.oz)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></td>
              <td className="n"><b>{r.value ? eur(r.value) : '–'}</b></td>
              <td>{r.source ? <span className="muted">{r.source}</span> : <span className="pill orange">missing</span>}</td>
              <td><div style={{ width: 90, height: 8, borderRadius: 8, background: 'var(--raised)' }}>
                <div style={{ width: `${r.confidence * 100}%`, height: 8, borderRadius: 8, background: 'var(--vis)' }} /></div></td>
              {t.ai_done && <td>{r.trade} {r.specialist && <span className="pill orange">get quote</span>}</td>}
            </tr>
          ))}</tbody>
        </table></div>
      </section>
      {!t.ai_done && <AiBar ai={ai} setAi={setAi} busy={aiBusy} onRun={() => runAi('prices')} title="AI: suggest missing prices"
        hint="and flag work outside your own trades. Real prices always win; AI prices are labelled." cta="Suggest prices" />}
    </div>
  )
}

/* ---------------------------------------------------------------------------------------- step 2 */
function Finding({ f, edit }) {
  const [q, setQ] = useState(f.question)
  const [p, setP] = useState(Math.round(f.probability * 100))
  useEffect(() => { setQ(f.question); setP(Math.round(f.probability * 100)) }, [f.question, f.probability])
  const on = f.status !== 'dismissed'
  return (
    <article className={`finding ${on ? '' : 'dismissed'}`}>
      <Toggle checked={on} onChange={(v) => edit(f.id, { status: v ? 'approved' : 'dismissed' })} label={on ? 'Dismiss finding' : 'Approve finding'} />
      <div>
        <h3>{f.title}</h3>
        <div className="meta"><span>Rule {f.rule}</span>{f.oz && <span>OZ {f.oz}</span>}<span>cost if it happens {eur(f.cost)}</span></div>
        <p className="reason">{f.reason}</p>
        {on && (
          <div className="finding-controls">
            <div className="seg tags" role="group" aria-label="Action">
              {TAGS.map(([k, l]) => <button key={k} className={k} aria-pressed={f.tag === k} onClick={() => edit(f.id, { tag: k })}>{l}</button>)}
            </div>
            <label className="prob">Probability
              <input className="input" type="number" min="0" max="100" step="5" value={p} onChange={(e) => setP(e.target.value)}
                onBlur={() => Number(p) / 100 !== f.probability && edit(f.id, { probability: Number(p) / 100 })} /> %</label>
          </div>
        )}
        {on && f.tag === 'ask' && (
          <label className="field" style={{ marginTop: 12 }}><span>Question to the client</span>
            <textarea className="input" rows="2" value={q} onChange={(e) => setQ(e.target.value)}
              onBlur={() => q !== f.question && edit(f.id, { question: q })} /></label>
        )}
      </div>
      <div className="eur big" style={{ color: on && f.exposure > 0 ? 'var(--text)' : 'var(--muted)' }}>{eur(f.exposure)}<small>at risk</small></div>
    </article>
  )
}

function StepChecks({ data, edit, ai, setAi, runAi, aiBusy }) {
  const rounds = Object.entries(data.findings).filter(([k]) => data.ran[k])
  const [tab, setTab] = useState('all')
  const list = (tab === 'all' ? rounds.flatMap(([, fs]) => fs) : data.findings[tab] || [])
    .slice().sort((a, b) => (a.tag === 'flag') - (b.tag === 'flag') || b.exposure - a.exposure)
  const top = rounds.flatMap(([, fs]) => fs).filter((f) => f.status !== 'dismissed' && f.exposure > 0).sort((a, b) => b.exposure - a.exposure)[0]
  return (
    <div className="grid cols cols-checks">
      <section className="panel">
        <div className="panel-head"><h2 className="display">Findings</h2><span className="aside">Untick to dismiss · choose the action · edit the question</span></div>
        <div className="round-tabs seg" role="group" aria-label="Round">
          <button aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All</button>
          {rounds.map(([k, fs]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{ROUND_NAMES[k]} ({fs.length})</button>)}
        </div>
        {list.length ? list.map((f) => <Finding key={f.id} f={f} edit={edit} />) : <p className="note">No findings in this round.</p>}
        {!data.ran.r3 && <div style={{ marginTop: 18 }}><AiBar ai={ai} setAi={setAi} busy={aiBusy} onRun={() => runAi('round3')}
          title="Round 3 · AI check" hint="unclear text, specialist trades, missing work. Answers are cached on disk." cta="Run AI check" /></div>}
        {data.llm_stats && <p className="note">AI calls: {data.llm_stats.calls} new, {data.llm_stats.cache_hits} from cache · tokens in/out {num(data.llm_stats.tokens_in)}/{num(data.llm_stats.tokens_out)}</p>}
      </section>
      <div className="grid">
        {top && (
          <section className="danger" aria-label="Biggest open risk">
            <span className="pill orange">Biggest risk · {ROUND_NAMES[top.round]}</span>
            <div className="big">{eur(top.exposure)}</div>
            <h3>{top.title}{top.oz ? ` · OZ ${top.oz}` : ''}</h3>
            <p>{top.reason}</p>
          </section>
        )}
        <section className="panel">
          <div className="panel-head"><h2 className="display">€ at risk, round by round</h2></div>
          <BurnDown data={data.burn.filter((b) => b.label !== 'After Specialist check' || data.ran.spec)} />
          <p className="note">Approving a finding with an action (ask, price in, document, get quote) counts as handled. Dismissed findings leave the total.</p>
        </section>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------------------- step 3 */
function StepBid({ params, setParams, sim }) {
  const s = sim?.summary
  const set = (k) => (v) => setParams({ ...params, [k]: v })
  const direct = params.direct ?? s?.default_direct ?? 0
  const cost = direct * (1 + params.bgk + params.agk)
  return (
    <div className="grid cols cols-bid">
      <section className="panel grid" style={{ gap: 22 }}>
        <div className="panel-head" style={{ marginBottom: 0 }}><h2 className="display">Our cost</h2><span className="aside">Zuschlagskalkulation</span></div>
        <label className="field"><span>Direct costs (labour, material, equipment, subcontractors)</span>
          <input className="input" type="number" min="0" step="100" value={Math.round(direct)}
            onChange={(e) => setParams({ ...params, direct: Number(e.target.value) })} /></label>
        <Range label="Site overheads BGK" value={params.bgk} min={0} max={0.4} step={0.005} format={(v) => `${num(v * 100, 1)} %`} onChange={set('bgk')} />
        <Range label="Company overheads AGK" value={params.agk} min={0} max={0.3} step={0.005} format={(v) => `${num(v * 100, 1)} %`} onChange={set('agk')} />
        <p className="note" style={{ margin: 0 }}>Our cost <b style={{ color: 'var(--text)' }}>{eur(cost)}</b>. The simulation chooses risk and profit (W&amp;G) on top.</p>
        <div className="panel-head" style={{ margin: '8px 0 0' }}><h2 className="display">The market</h2></div>
        <Range label="Number of competitors" value={params.n_competitors} min={1} max={12} step={1} format={(v) => v} onChange={set('n_competitors')} />
        <div className="seg" role="group" aria-label="Award rule">
          <button aria-pressed={params.award_rule === 'lowest'} onClick={() => set('award_rule')('lowest')}>Lowest bid wins (Germany)</button>
          <button aria-pressed={params.award_rule === 'second_lowest'} onClick={() => set('award_rule')('second_lowest')}>Second lowest</button>
        </div>
        <Range label="Competitors' typical markup" value={params.competitor_markup} min={0} max={0.15} step={0.005} format={(v) => `${num(v * 100, 1)} %`} onChange={set('competitor_markup')} />
        <Range label="Estimating error (how far bids scatter)" value={params.spread} min={0.01} max={0.15} step={0.005} format={(v) => `${num(v * 100, 1)} %`} onChange={set('spread')} />
        <Range label="Lowest markup we accept" value={params.min_margin} min={0} max={0.1} step={0.005} format={(v) => `${num(v * 100, 1)} %`} onChange={set('min_margin')} />
        <Range label="What-if: material price change after bidding" value={params.material} min={-0.1} max={0.3} step={0.01} format={(v) => signedPct(v, 0)} onChange={set('material')} />
      </section>
      <div className="grid">
        {s && (
          <section className="panel bid-hero">
            <div><div className="label">Recommended bid</div><div className="big bid-big">{eur(s.bid)}</div></div>
            <p style={{ margin: 0, color: 'var(--muted)', maxWidth: '58ch' }}>
              Markup <b style={{ color: 'var(--text)' }}>{signedPct(s.markup)}</b> on our cost. We won <b style={{ color: 'var(--text)' }}>{num(s.wins)}</b> of {num(s.runs)} simulated tenders
              ({pct(s.win_prob)}); expected profit <b style={{ color: 'var(--text)' }}>{eur(s.expected_profit)}</b> per tender, <b style={{ color: 'var(--text)' }}>{eur(s.profit_if_win)}</b> when we win.
              {' '}{pct(s.loss_if_win_prob)} of the wins lose money. Risks priced in: {eur(s.priced_in)} · open risks in the simulation: {s.open_risks}.
            </p>
          </section>
        )}
        {sim && <>
          <section className="panel"><div className="panel-head"><h2 className="display">Chance of winning vs markup</h2>
            <span className="aside">Too low: you win but often lose money. Too high: you rarely win.</span></div>
            <MarkupCurve curve={sim.curve} best={s.markup} /></section>
          <section className="panel"><div className="panel-head"><h2 className="display">What might each competitor bid?</h2>
            <span className="aside">Pill: middle 80 % of bids · dot: median · orange: usually cheaper than us</span></div>
            <CompetitorRanges rows={sim.competitors} ourBid={s.bid} /></section>
          <div className="grid cols cols-halves">
            <section className="panel"><div className="panel-head"><h2 className="display">{num(s.runs)} simulated tenders</h2></div>
              <TenderDots hist={sim.tenders} ourBid={s.bid} award={params.award_rule} />
              <div className="legend"><span><i style={{ background: 'var(--vis)' }} />We win</span><span><i style={{ background: 'var(--text)', opacity: 0.55 }} />A competitor is cheaper</span><span><i style={{ background: 'var(--orange)' }} />Our bid</span></div></section>
            <section className="panel"><div className="panel-head"><h2 className="display">What we earn when we win</h2></div>
              <ProfitBars hist={sim.profit} />
              <div className="legend"><span><i style={{ background: 'var(--vis)' }} />Profit</span><span><i style={{ background: 'var(--red)' }} />Won, but the job costs more than our bid</span></div></section>
          </div>
        </>}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------------------- step 4 */
function StepReport({ data, sim }) {
  const [deadline, setDeadline] = useState('')
  const all = Object.entries(data.findings).filter(([k]) => data.ran[k]).flatMap(([, fs]) => fs).filter((f) => f.status !== 'dismissed')
  const questions = all.filter((f) => f.tag === 'ask' && f.question)
  return (
    <div className="grid cols cols-report">
      <section className="panel grid">
        <div className="panel-head" style={{ marginBottom: 0 }}><h2 className="display">Risk report</h2></div>
        <p className="muted" style={{ margin: 0 }}>Excel with the summary, every finding not dismissed with its € at risk and action, the questions to the client
          {sim ? ' and the recommended bid.' : '.'}</p>
        <label className="field"><span>Deadline for questions to the client (from the tender letter)</span>
          <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        <a className="btn" href={api.reportUrl(data.sid, deadline)} download><Icon d={I.download} /> Download risk report (.xlsx)</a>
      </section>
      <section className="panel">
        <div className="panel-head"><h2 className="display">Questions to send</h2><span className="aside">{questions.length} questions</span></div>
        {questions.length ? questions.map((f) => (
          <div key={f.id} className="finding" style={{ gridTemplateColumns: '1fr auto' }}>
            <div><div className="meta">{f.oz ? `OZ ${f.oz} · ` : ''}{f.title}</div><p style={{ margin: '6px 0 0' }}>{f.question}</p></div>
            <span className="pill vis">ask</span>
          </div>
        )) : <p className="note">No questions yet. Set a finding's action to "Ask" to add one.</p>}
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------- app */
export default function App() {
  const [data, setData] = useState(null)
  const [step, setStep] = useState('checks')
  const [error, setError] = useState(null)
  const [ai, setAi] = useState({ provider: 'claude', api_key: '' })
  const [aiBusy, setAiBusy] = useState(false)
  const [params, setParams] = useState(DEFAULT_BID)
  const [sim, setSim] = useState(null)
  const sid = data?.sid

  const guard = useCallback(async (fn) => {
    setError(null)
    try { setData(await fn()) } catch (e) { setError(e.message) }
  }, [])
  const edit = (id, patch) => guard(() => api.editFinding(sid, id, patch))
  const update = (patch) => guard(() => api.settings(sid, patch))
  const runAi = async (kind) => {
    setAiBusy(true)
    await guard(() => (kind === 'prices' ? api.aiPrices(sid, ai) : api.aiRound3(sid, ai)))
    setAiBusy(false)
  }

  // Re-run the simulation whenever findings, prices or the bid inputs change (debounced for sliders)
  const findingsKey = useMemo(() => (data ? JSON.stringify([data.findings, data.triage.total]) : ''), [data])
  useEffect(() => {
    if (!sid) return
    const t = setTimeout(() => {
      api.simulate(sid, params).then(setSim).catch((e) => setError(e.message))
    }, 220)
    return () => clearTimeout(t)
  }, [sid, params, findingsKey])

  const counts = data && {
    checks: Object.entries(data.findings).filter(([k]) => data.ran[k]).flatMap(([, f]) => f).filter((f) => f.status !== 'dismissed' && f.tag !== 'flag').length,
    prices: data.triage.unpriced_count,
  }
  const current = STEPS.find((s) => s.key === step)
  const heads = {
    prices: ['Prices & triage', 'Reference prices, inflation and your own prices. The few items that carry most of the value come first.'],
    checks: ['Checks', 'Plain-code rules first, AI last. Every finding is a probability × cost in €, and you decide what happens to it.'],
    bid: ['Bid decision', 'Monte Carlo: 10,000 tenders against the competitors, with the open risks from step 2 hitting our cost.'],
    report: ['Risk report', 'Everything you decided, ready to send.'],
  }

  return (
    <div className="app">
      <header className="top">
        <Brand />
        {data && (
          <nav className="steps" aria-label="Steps">
            {STEPS.map((s) => (
              <button key={s.key} className="step" aria-current={step === s.key ? 'step' : undefined} onClick={() => setStep(s.key)}>
                <i>{s.n}</i>{s.label}{counts[s.key] > 0 && <span className="count">{counts[s.key]}</span>}
              </button>
            ))}
          </nav>
        )}
        {data && (
          <div className="top-right">
            <span className="file-chip"><Icon d={I.file} size={16} /><b>{data.lv.file}</b></span>
            <button className="icon-btn" onClick={() => { setData(null); setSim(null); setParams(DEFAULT_BID) }} aria-label="Close this LV" title="Close this LV"><Icon d={I.x} /></button>
            <a className="btn" href={api.reportUrl(data.sid)} download><Icon d={I.download} /> Report</a>
          </div>
        )}
      </header>

      {error && <div className="error" role="alert">{error}</div>}

      {!data ? (
        <Start onLoaded={(d) => { setData(d); setStep('checks') }} setError={setError} />
      ) : (
        <main>
          <div className="page-head">
            <h1 className="display">{data.lv.project}</h1>
            <p>{data.lv.items} items · {data.lv.notes} notes · {data.lv.lump_sum} lump-sum · {data.lv.optional} optional
              {data.lv.phase ? ` · GAEB phase ${data.lv.phase}` : ''}</p>
          </div>
          <Kpis data={data} sim={sim} />
          <div className="page-head" style={{ marginTop: 40 }}>
            <h1 className="display" style={{ fontSize: 34 }}><span style={{ color: 'var(--vis)' }}>{current.n}</span> {heads[step][0]}</h1>
            <p>{heads[step][1]}</p>
            {step !== 'report' && <div className="right">
              <button className="btn ghost small" onClick={() => setStep(STEPS[current.n].key)}>Next: {STEPS[current.n].label} <Icon d={I.arrow} size={16} /></button>
            </div>}
          </div>
          {step === 'prices' && <StepPrices data={data} update={update} ai={ai} setAi={setAi} runAi={runAi} aiBusy={aiBusy} />}
          {step === 'checks' && <StepChecks data={data} edit={edit} ai={ai} setAi={setAi} runAi={runAi} aiBusy={aiBusy} />}
          {step === 'bid' && <StepBid params={params} setParams={setParams} sim={sim} />}
          {step === 'report' && <StepReport data={data} sim={sim} />}
        </main>
      )}
    </div>
  )
}
