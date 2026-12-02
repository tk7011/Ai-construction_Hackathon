import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api.js'
import { CompetitorRanges, Funnel, MarkupCurve, MiniDots, ProfitSteps, TenderDots } from './Charts.jsx'
import { eur, num, pct, signedPct } from './format.js'

const STEPS = [
  { key: 'prices', label: 'Prices', title: 'Prices & triage' },
  { key: 'checks', label: 'Checks', title: 'Checks' },
  { key: 'bid', label: 'Bid', title: 'Bid decision' },
  { key: 'report', label: 'Report', title: 'Risk report' },
]
const ROUND_NAMES = { spec: 'Specialist work', r1: 'Round 1 · Simple checks', r2: 'Round 2 · Completeness', r3: 'Round 3 · AI check' }
const TAGS = [['ask', 'Ask', 'var(--green-2)'], ['price_in', 'Price in', 'var(--blue)'], ['document', 'Document', 'var(--pink)'],
  ['get_quote', 'Get quote', 'var(--orange)'], ['flag', 'Flag', '#B4B7BE']]
const DEFAULT_BID = { bgk: 0.10, agk: 0.08, n_competitors: 5, award_rule: 'lowest', competitor_markup: 0.05, spread: 0.05,
  min_margin: 0.01, material: 0, region: '', building_type: '', bidders: [] }
const PROFILE_FIELDS = [
  ['name', 'Bidder', 'text', 150], ['region', 'Region', 'text', 110], ['building_type', 'Building type', 'text', 110],
  ['trade', 'Trade', 'text', 110], ['material', 'Material', 'material', 100], ['value_from', 'Value from €', 'num', 100],
  ['value_below', 'Value below €', 'num', 100], ['min_share_pct', 'Min. material %', 'num', 80],
  ['markup_shift_pp', 'Markup shift pp', 'num', 80], ['market_gap_pct', 'Market gap %', 'num', 80],
  ['markup_sd_pp', 'Spread pp', 'num', 80], ['bid_probability_pct', 'Bids %', 'num', 80], ['evidence', 'Evidence', 'text', 220],
]

/* ------------------------------------------------------------------------------------------- bits */
const Icon = ({ d, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const I = {
  download: <><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
  upload: <><path d="M12 20V9" /><path d="m7 14 5-5 5 5" /><path d="M5 4h14" /></>,
  file: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></>,
  spark: <><path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" /><path d="M19 3v4M17 5h4" /></>,
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  x: <><path d="M6 6l12 12M18 6 6 18" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  bulb: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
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
  return (
    <label className="range">
      <span className="top-line"><span>{label}</span><b>{format(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} style={{ '--p': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function Bar({ label, value, share, colour }) {
  return (
    <div className="bar-row">
      <div className="top-line"><span>{label}</span><b>{value}</b></div>
      <div className="track"><div className="fill" style={{ width: `${Math.max(share * 100, share > 0 ? 2 : 0)}%`, '--c': colour }} /></div>
    </div>
  )
}

/* The AI prompt bar: choose a model, see right away whether it can run, run it as a job with progress */
function AiPrompt({ ai, setAi, question, cta, job, onRun }) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    const t = setTimeout(() => api.llmStatus(ai).then(setStatus).catch(() => setStatus(null)), 350)
    return () => clearTimeout(t)
  }, [ai])
  const running = job && !job.done
  return (
    <div className="prompt">
      <div className="q"><Icon d={I.spark} size={16} />{question}
        {status && <span className={`status ${status.ok ? 'ok' : 'bad'}`}><i />{status.ok ? `Ready · ${status.message}` : status.message}</span>}
      </div>
      <div className="box">
        <div className="seg" role="group" aria-label="Model">
          {[['claude', 'Claude API'], ['ollama', 'Local (Ollama)']].map(([k, l]) => (
            <button key={k} aria-pressed={ai.provider === k} onClick={() => setAi({ ...ai, provider: k })}>{l}</button>
          ))}
        </div>
        {ai.provider === 'claude'
          ? <input type="password" placeholder="Paste an Anthropic API key, or start the server with ANTHROPIC_API_KEY set" value={ai.api_key}
              onChange={(e) => setAi({ ...ai, api_key: e.target.value })} aria-label="Anthropic API key" />
          : <span className="note" style={{ flex: 1 }}>Uses Ollama on this computer (localhost:11434). Nothing leaves the machine.</span>}
        <button className="btn blue" onClick={onRun} disabled={running || (status && !status.ok)}>
          {running ? <span className="spin" /> : <Icon d={I.spark} size={16} />}{running ? 'Running…' : cta}</button>
      </div>
      {running && <><div className="progress"><div style={{ width: `${job.progress * 100}%` }} /></div><p className="note" style={{ margin: '6px 4px 0' }}>{job.message}</p></>}
      {job?.error && <div className="error" role="alert">{job.error}</div>}
    </div>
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
      <div className={`card drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}>
        <h1>Drop an LV.<br /><span className="muted">See the € at risk before you bid.</span></h1>
        <p className="muted" style={{ margin: 0, maxWidth: '52ch' }}>GAEB XML, GAEB 90 or PDF. Rules, prices and the bid simulation run on this computer; LV text only goes to an AI model when you start an AI step.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn big" onClick={() => input.current.click()} disabled={busy}>{busy ? <span className="spin" /> : <Icon d={I.upload} />} Upload LV</button>
          {samples?.demo && <button className="btn big light" onClick={() => run(api.loadDemo)} disabled={busy}>Try the demo LV <Icon d={I.arrow} /></button>}
          {samples?.project && <button className="btn big light" onClick={() => run(() => api.loadSample('__project__'))} disabled={busy}>Demo project 79-222</button>}
        </div>
        {samples?.private?.length > 0 && (
          <select className="input" style={{ maxWidth: 360 }} defaultValue="" onChange={(e) => e.target.value && run(() => api.loadSample(e.target.value))}>
            <option value="">…or pick a private sample</option>
            {samples.private.map((n) => <option key={n}>{n}</option>)}
          </select>
        )}
        <input ref={input} type="file" hidden accept=".x81,.x82,.x83,.x84,.x86,.d81,.d82,.d83,.d84,.d86,.pdf,.xml" onChange={(e) => take(e.target.files[0])} />
      </div>
      <div className="card">
        <div className="card-head"><h2>Four steps, one decision</h2></div>
        <ol className="start-list">
          {[['Prices and triage', 'Reference prices and the few items that carry 80 % of the value', 'var(--green-2)'],
            ['Checks', 'Three rounds of findings, each priced as probability × cost in €', 'var(--blue)'],
            ['Bid decision', '10,000 simulated tenders against your competitors', 'var(--pink)'],
            ['Risk report', 'Excel with every finding, its action and the questions to the client', 'var(--orange)']].map(([t, d, c], i) => (
            <li key={t}><span className="num" style={{ background: c }}>{i + 1}</span><div><b>{t}</b><span>{d}</span></div></li>
          ))}
        </ol>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------------------------- KPIs */
function Kpis({ data, sim }) {
  const s = sim?.summary
  return (
    <section className="grid l-kpis" aria-label="Summary">
      <div className="card kpi"><div className="label">Recommended bid</div><div className="figure">{s ? eur(s.bid) : '–'}</div>
        <div className="mini"><MiniDots share={s ? Math.min(s.markup / 0.1 + 0.3, 1) : 0} colour="var(--blue)" soft="var(--blue-soft)" /></div>
        <div className="foot">markup <b>{s ? signedPct(s.markup) : '–'}</b> on our cost of {s ? eur(s.cost) : '–'}</div></div>
      <div className="card kpi"><div className="label">Chance of winning</div><div className="figure">{s ? pct(s.win_prob) : '–'}</div>
        <div className="mini"><MiniDots share={s?.win_prob ?? 0} /></div>
        <div className="foot">won <b>{s ? num(s.wins) : '–'}</b> of {s ? num(s.runs) : '–'} simulated tenders</div></div>
      <div className="card kpi"><div className="label">Wins that lose money</div><div className="figure">{s ? pct(s.loss_if_win_prob) : '–'}</div>
        <div className="mini"><MiniDots share={s?.loss_if_win_prob ?? 0} colour="var(--pink)" soft="var(--pink-soft)" /></div>
        <div className="foot">the winner's curse at this markup</div></div>
      <div className="card kpi"><div className="label">LV value</div><div className="figure">{eur(data.triage.total)}</div>
        <div className="mini"><MiniDots share={data.lv.items ? 1 - data.triage.unpriced_count / data.lv.items : 0} colour="var(--orange)" soft="var(--orange-soft)" /></div>
        <div className="foot"><b>{data.triage.unpriced_count}</b> of {data.lv.items} items without a price</div></div>
    </section>
  )
}

/* ---------------------------------------------------------------------------------------- step 1 */
function StepPrices({ data, update, aiProps }) {
  const [draft, setDraft] = useState({})
  const t = data.triage
  const save = (oz) => {
    if (!(oz in draft)) return
    const v = draft[oz] === '' ? null : Number(String(draft[oz]).replace(',', '.'))
    setDraft(({ [oz]: _, ...rest }) => rest)
    if (v === null || !Number.isNaN(v)) update({ prices: { [oz]: v } })
  }
  const priced = t.rows.filter((r) => r.value).sort((a, b) => b.value - a.value)
  const colours = ['var(--green-2)', 'var(--blue)', 'var(--pink)', 'var(--orange)']
  return (
    <div className="grid">
      <div className="grid l-2-1">
        <section className="card">
          <div className="card-head"><h2>Where the money is</h2><span className="aside">{t.focus_count} of {data.lv.items} items carry 80 % of the value</span></div>
          <div className="figure" style={{ fontSize: 54, margin: '4px 0 20px' }}>{eur(t.total)} <span className="delta"><span className="tri" />{t.focus_count} focus items</span></div>
          <div className="bars">
            {priced.slice(0, 6).map((r, i) => <Bar key={r.oz} label={`${r.oz} · ${r.short_text}`} value={eur(r.value)} share={r.value / t.total} colour={colours[i % 4]} />)}
            {!priced.length && <p className="note">No item has a price yet. Enter prices below or let the AI suggest them.</p>}
          </div>
        </section>
        <section className="card grid" style={{ alignContent: 'start', gap: 18 }}>
          <div className="card-head" style={{ marginBottom: 0 }}><h2>Price settings</h2></div>
          <Range label="Construction price increase per year" value={data.settings.inflation} min={0} max={0.15} step={0.005}
            format={(v) => `${num(v * 100, 1)} %`} onChange={(v) => update({ inflation: v })} />
          <p className="note" style={{ margin: 0 }}>Lifts old reference prices to today. Check the Destatis Baupreisindex.</p>
          <label style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Toggle checked={data.settings.site_setup} onChange={(v) => update({ site_setup: v })} label="Check project-wide site setup" />
            <span>Check project-wide site setup</span>
          </label>
        </section>
      </div>
      <section className="card">
        <div className="card-head"><h2>Check and enter prices</h2><span className="aside">Type your own €/unit where a price is missing or wrong. Your price beats every other source.</span></div>
        <div className="table-wrap"><table>
          <thead><tr><th>OZ</th><th>Short text</th><th className="n">Qty</th><th>Unit</th><th className="n">€/unit</th><th className="n">Value</th><th>Price source</th><th>Match</th>{t.ai_done && <th>Trade</th>}</tr></thead>
          <tbody>{t.rows.map((r) => (
            <tr key={r.oz}>
              <td className="mono">{r.oz}</td><td>{r.short_text}</td><td className="n">{num(r.qty, r.qty % 1 ? 2 : 0)}</td><td>{r.unit}</td>
              <td className="n"><input className="cell price-input" inputMode="decimal" aria-label={`€ per unit for ${r.oz}`}
                value={r.oz in draft ? draft[r.oz] : (r.unit_price ?? '')} placeholder="enter"
                onChange={(e) => setDraft({ ...draft, [r.oz]: e.target.value })} onBlur={() => save(r.oz)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></td>
              <td className="n">{r.value ? eur(r.value) : '–'}</td>
              <td>{r.source ? <span className="muted">{r.source}</span> : <span className="pill pink">missing</span>}</td>
              <td><div className="track" style={{ width: 90, height: 8 }}><div className="fill" style={{ width: `${r.confidence * 100}%`, '--c': 'var(--green-2)' }} /></div></td>
              {t.ai_done && <td>{r.trade} {r.specialist && <span className="pill orange">get quote</span>}</td>}
            </tr>
          ))}</tbody>
        </table></div>
        {!t.ai_done && <AiPrompt {...aiProps('prices')} question="Suggest prices for the items without one, and flag work outside our own trades?" cta="Suggest prices" />}
      </section>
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
        <div className="meta"><span>{ROUND_NAMES[f.round]}</span><span>Rule {f.rule}</span>{f.oz && <span>OZ {f.oz}</span>}<span>cost if it happens {eur(f.cost)}</span></div>
        <p className="reason">{f.reason}</p>
        {on && (
          <div className="finding-controls">
            <div className="seg tags" role="group" aria-label="Action">
              {TAGS.map(([k, l]) => <button key={k} className={k} aria-pressed={f.tag === k} onClick={() => edit(f.id, { tag: k })}>{l}</button>)}
            </div>
            <label className="prob">Probability
              <input className="cell" type="number" min="0" max="100" step="5" value={p} onChange={(e) => setP(e.target.value)}
                onBlur={() => Number(p) / 100 !== f.probability && edit(f.id, { probability: Number(p) / 100 })} /> %</label>
          </div>
        )}
        {on && f.tag === 'ask' && (
          <label className="field" style={{ marginTop: 12 }}><span>Question to the client</span>
            <textarea className="input" rows="2" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== f.question && edit(f.id, { question: q })} /></label>
        )}
      </div>
      <div className="eur figure" style={{ color: on && f.exposure > 0 ? 'var(--ink)' : 'var(--faint)' }}>{eur(f.exposure)}<small>at risk</small></div>
    </article>
  )
}

function StepChecks({ data, edit, aiProps }) {
  const rounds = Object.entries(data.findings).filter(([k]) => data.ran[k])
  const all = rounds.flatMap(([, fs]) => fs)
  const active = all.filter((f) => f.status !== 'dismissed')
  const [tab, setTab] = useState('all')
  const list = (tab === 'all' ? all : data.findings[tab] || []).slice().sort((a, b) => (a.tag === 'flag') - (b.tag === 'flag') || b.exposure - a.exposure)
  const top = active.filter((f) => f.exposure > 0).sort((a, b) => b.exposure - a.exposure)[0]
  const total = data.summary.exposure
  const columns = data.burn.filter((b) => b.label !== 'After Specialist check' || data.ran.spec)
    .map((b) => ({ ...b, label: b.label.replace('After ', 'After ').replace('LV as received', 'As received') }))
  const byTag = TAGS.map(([k, l, c]) => ({ k, l, c, v: active.filter((f) => f.tag === k).reduce((a, f) => a + f.exposure, 0), n: active.filter((f) => f.tag === k).length }))
  return (
    <div className="grid">
      <div className="grid l-checks">
        <section className="card">
          <div className="card-head"><h2>€ at risk through the checks</h2><span className="aside">Approved with an action = handled</span></div>
          <Funnel columns={columns} />
          {!data.ran.r3 && <AiPrompt {...aiProps('round3')} question="Run round 3: what is unclear, specialist or missing in this LV?" cta="Run AI check" />}
          {data.llm_stats && <p className="note">AI calls: {data.llm_stats.calls} new, {data.llm_stats.cache_hits} from cache · tokens in/out {num(data.llm_stats.tokens_in)}/{num(data.llm_stats.tokens_out)}</p>}
        </section>
        <section className="card">
          <div className="card-head"><h2>Exposure</h2></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div className="figure" style={{ fontSize: 60 }}>{eur(total)}</div>
            <span className="delta">{data.summary.to_act} to act on</span>
          </div>
          <div style={{ borderTop: '1px solid var(--line)', margin: '20px 0 18px' }} />
          <div className="bars">
            {byTag.filter((t) => t.n).map((t) => <Bar key={t.k} label={`${t.l} · ${t.n}`} value={eur(t.v)} share={total ? t.v / total : 0} colour={t.c} />)}
          </div>
          <div className="label" style={{ margin: '22px 0 12px' }}>By check</div>
          <div className="bars">
            {rounds.map(([k, fs], i) => {
              const v = fs.filter((f) => f.status !== 'dismissed').reduce((a, f) => a + f.exposure, 0)
              return <Bar key={k} label={`${ROUND_NAMES[k]} · ${fs.length}`} value={eur(v)} share={total ? v / total : 0} colour={['var(--blue)', 'var(--pink)', 'var(--green-2)', 'var(--orange)'][i % 4]} />
            })}
          </div>
          <p className="note" style={{ marginBottom: 0, marginTop: 18 }}>{data.summary.questions} questions to the client</p>
        </section>
      </div>
      <div className="grid l-checks">
        <section className="card">
          <div className="card-head"><h2>Findings</h2><span className="aside">Untick to dismiss · choose the action · edit the question</span></div>
          <div className="seg" role="group" aria-label="Round" style={{ marginBottom: 14 }}>
            <button aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All ({all.length})</button>
            {rounds.map(([k, fs]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{ROUND_NAMES[k]} ({fs.length})</button>)}
          </div>
          {list.length ? list.map((f) => <Finding key={f.id} f={f} edit={edit} />) : <p className="note">No findings in this round.</p>}
        </section>
        {top ? (
          <section className="insight" aria-label="Biggest open risk">
            <span className="tag"><Icon d={I.bulb} size={15} />Biggest risk · {ROUND_NAMES[top.round]}</span>
            <div className="figure">{eur(top.exposure)}</div>
            <h3>{top.title}{top.oz ? ` · OZ ${top.oz}` : ''}</h3>
            <p>{top.reason}</p>
            <div className="steps-line" aria-hidden="true">{active.filter((f) => f.exposure > 0).slice(0, 6).map((f, i) => <i key={f.id} className={i === 0 ? 'on' : ''} />)}</div>
          </section>
        ) : <section className="card"><div className="card-head"><h2>No open risk</h2></div><p className="note">Every finding is dismissed or worth €0.</p></section>}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------------------- step 3 */
function Competitors({ params, setParams, sim, ai }) {
  const [approved, setApproved] = useState(null)
  const [draft, setDraft] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const file = useRef()
  const load = useCallback(() => api.competitors().then((d) => { setApproved(d); setDraft(d.rules.map((r) => ({ ...r }))) }), [])
  useEffect(() => { load().catch((e) => setMsg({ error: e.message })) }, [load])
  if (!approved) return null
  const dirty = JSON.stringify(draft) !== JSON.stringify(approved.rules)
  const act = async (label, fn) => {
    setBusy(label); setMsg(null)
    try { await fn() } catch (e) { setMsg({ error: e.message }) } finally { setBusy('') }
  }
  const setCell = (i, k, v) => setDraft(draft.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const addRules = (rules, from) => { setDraft([...draft, ...rules]); setMsg({ ok: `${rules.length} draft rule${rules.length === 1 ? '' : 's'} added from ${from}. Check them, then approve and save.` }) }
  const clean = (rows) => rows.map((r) => Object.fromEntries(PROFILE_FIELDS.map(([k, , type]) => [k, type === 'num' ? (r[k] === '' || r[k] == null ? null : Number(r[k])) : (r[k] ?? '')])))
  const selected = params.bidders.filter((n) => approved.names.includes(n))
  const togglePick = (n) => setParams({ ...params, bidders: selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n] })
  return (
    <section className="card">
      <div className="card-head"><h2>Competitors</h2><span className="aside">Named bidders from your observations and tender history; the rest of the field stays generic</span></div>
      <div className="grid l-halves" style={{ gap: 14 }}>
        <label className="field"><span>Project region</span><input className="input" value={params.region} placeholder="e.g. Rosenheim" onChange={(e) => setParams({ ...params, region: e.target.value })} /></label>
        <label className="field"><span>Building type</span><input className="input" value={params.building_type} placeholder="e.g. School" onChange={(e) => setParams({ ...params, building_type: e.target.value })} /></label>
      </div>

      <div style={{ marginTop: 18 }}>
        <div className="label" style={{ marginBottom: 8 }}>Bidders in this tender ({selected.length} of {params.n_competitors} places)</div>
        {approved.names.length ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {approved.names.map((n) => <button key={n} className="pick" aria-pressed={selected.includes(n)}
              disabled={!selected.includes(n) && selected.length >= params.n_competitors} onClick={() => togglePick(n)}>
              {selected.includes(n) && <Icon d={<path d="m5 12 5 5 9-10" />} size={14} />}{n}</button>)}
          </div>
        ) : <p className="note" style={{ margin: 0 }}>No approved bidder profiles yet. Add rules below from an observation, a tender-history CSV or by hand, then approve and save.</p>}
      </div>

      {sim?.bidders?.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 14 }}><table>
          <thead><tr><th>Bidder</th><th className="n">Markup</th><th className="n">Spread</th><th className="n">Bids</th><th className="n">Market gap</th><th className="n">Wins when we lose</th></tr></thead>
          <tbody>{sim.bidders.map((b) => (
            <tr key={b.name}><td>{b.name}</td><td className="n">{pct(b.markup, 1)}</td><td className="n">{pct(b.spread, 1)}</td>
              <td className="n">{pct(b.participation)}</td><td className="n">{signedPct(b.market_gap)}</td>
              <td className="n">{sim.loss_shares[b.name] != null ? pct(sim.loss_shares[b.name], 1) : '–'}</td></tr>
          ))}</tbody>
        </table><p className="note">{params.n_competitors - sim.bidders.length} remaining places use generic competitors.</p></div>
      )}

      <div className="grid l-halves" style={{ marginTop: 22, gap: 14 }}>
        <div className="prompt" style={{ marginTop: 0 }}>
          <div className="q"><Icon d={I.spark} size={16} />Turn an observation into rules</div>
          <textarea className="input" rows="3" value={note} placeholder="Müller Bau bids aggressively in Rosenheim, about 2 % below the others." onChange={(e) => setNote(e.target.value)} />
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn blue small" disabled={!note.trim() || !!busy}
              onClick={() => act('ai', async () => addRules((await api.interpret(note, ai)).rules, 'the observation'))}>
              {busy === 'ai' ? <span className="spin" /> : <Icon d={I.spark} size={14} />} Interpret with AI</button>
            <span className="note">Uses the model chosen in the AI bars ({ai.provider === 'claude' ? 'Claude API' : 'Ollama'}).</span>
          </div>
        </div>
        <div className="prompt" style={{ marginTop: 0, background: 'linear-gradient(180deg, #E9F8EE, #F3FBF6)', borderColor: '#CDEFD8' }}>
          <div className="q"><Icon d={I.calendar} size={16} />Summarise past tender results</div>
          <p className="note" style={{ margin: '0 4px 10px' }}>CSV with tender, region, bidder, bid_eur, winner. Each bidder's price is compared with the median bid of that tender.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn small" disabled={!!busy} onClick={() => file.current.click()}>{busy === 'csv' ? <span className="spin" /> : <Icon d={I.upload} size={14} />} Upload history CSV</button>
            <a className="btn light small" href={api.exampleCsvUrl} download>Example CSV</a>
          </div>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => {
            const f = e.target.files[0]; e.target.value = ''
            if (f) act('csv', async () => addRules((await api.history(f)).rules, f.name))
          }} />
        </div>
      </div>
      {msg?.error && <div className="error" role="alert">{msg.error}</div>}
      {msg?.ok && <div className="ok-msg">{msg.ok}</div>}

      <div className="card-head" style={{ margin: '24px 0 10px' }}><h2 style={{ fontSize: 16 }}>Bidder profiles</h2>
        <span className="aside">Blank conditions match every project. A −2 markup shift turns 5 % into 3 %; a −2 market gap multiplies the bid by 0.98.</span></div>
      <div className="table-wrap"><table>
        <thead><tr>{PROFILE_FIELDS.map(([k, l]) => <th key={k}>{l}</th>)}<th /></tr></thead>
        <tbody>
          {draft.map((r, i) => (
            <tr key={i}>
              {PROFILE_FIELDS.map(([k, l, type, w]) => (
                <td key={k} style={{ minWidth: w }}>
                  {type === 'material'
                    ? <select className="cell" value={r[k] || ''} aria-label={l} onChange={(e) => setCell(i, k, e.target.value)}>
                        <option value="">any</option>{approved.materials.map((m) => <option key={m}>{m}</option>)}</select>
                    : <input className="cell" value={r[k] ?? ''} aria-label={l} inputMode={type === 'num' ? 'decimal' : undefined}
                        onChange={(e) => setCell(i, k, e.target.value)} />}
                </td>
              ))}
              <td><button className="x-btn" aria-label="Remove rule" onClick={() => setDraft(draft.filter((_, j) => j !== i))}><Icon d={I.x} size={15} /></button></td>
            </tr>
          ))}
          {!draft.length && <tr><td colSpan={PROFILE_FIELDS.length + 1} className="note">No rules yet.</td></tr>}
        </tbody>
      </table></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn light small" onClick={() => setDraft([...draft, Object.fromEntries(PROFILE_FIELDS.map(([k, , t]) => [k, t === 'num' ? null : '']))])}><Icon d={I.plus} size={14} /> Add rule</button>
        <button className="btn small" disabled={!dirty || !!busy} onClick={() => act('save', async () => {
          const d = await api.saveCompetitors(clean(draft), approved.rules); setApproved(d); setDraft(d.rules.map((r) => ({ ...r }))); setMsg({ ok: 'Profiles approved and saved.' })
        })}>{busy === 'save' && <span className="spin" />} Approve and save</button>
        <button className="btn light small" disabled={!dirty} onClick={() => { setDraft(approved.rules.map((r) => ({ ...r }))); setMsg(null) }}>Discard edits</button>
        {dirty && <span className="note">Unsaved changes. The simulation only uses approved profiles.</span>}
      </div>
    </section>
  )
}

function StepBid({ params, setParams, sim, ai }) {
  const s = sim?.summary
  const set = (k) => (v) => setParams({ ...params, [k]: v })
  const direct = params.direct ?? s?.default_direct ?? 0
  const cost = direct * (1 + params.bgk + params.agk)
  const p1 = (v) => `${num(v * 100, 1)} %`
  return (
    <div className="grid l-bid">
      <section className="card grid" style={{ gap: 20 }}>
        <div className="card-head" style={{ marginBottom: 0 }}><h2>Our cost</h2><span className="aside">Zuschlagskalkulation</span></div>
        <label className="field"><span>Direct costs: labour, material, equipment, subcontractors (€)</span>
          <input className="input" type="number" min="0" step="100" value={Math.round(direct)} onChange={(e) => setParams({ ...params, direct: Number(e.target.value) })} /></label>
        <Range label="Site overheads BGK" value={params.bgk} min={0} max={0.4} step={0.005} format={p1} onChange={set('bgk')} />
        <Range label="Company overheads AGK" value={params.agk} min={0} max={0.3} step={0.005} format={p1} onChange={set('agk')} />
        <p className="note" style={{ margin: 0 }}>Our cost <b style={{ color: 'var(--ink)' }}>{eur(cost)}</b>. The simulation chooses risk and profit (W&amp;G) on top.</p>
        <div className="card-head" style={{ margin: '8px 0 0' }}><h2>The market</h2></div>
        <Range label="Number of competitors" value={params.n_competitors} min={1} max={12} step={1} format={(v) => v}
          onChange={(v) => setParams({ ...params, n_competitors: v, bidders: params.bidders.slice(0, v) })} />
        <div className="seg" role="group" aria-label="Award rule">
          <button aria-pressed={params.award_rule === 'lowest'} onClick={() => set('award_rule')('lowest')}>Lowest bid wins (Germany)</button>
          <button aria-pressed={params.award_rule === 'second_lowest'} onClick={() => set('award_rule')('second_lowest')}>Second lowest</button>
        </div>
        <Range label="Competitors' typical markup" value={params.competitor_markup} min={0} max={0.15} step={0.005} format={p1} onChange={set('competitor_markup')} />
        <Range label="Estimating error (how far bids scatter)" value={params.spread} min={0.01} max={0.15} step={0.005} format={p1} onChange={set('spread')} />
        <Range label="Lowest markup we accept" value={params.min_margin} min={0} max={0.1} step={0.005} format={p1} onChange={set('min_margin')} />
        <Range label="What-if: material price change after bidding" value={params.material} min={-0.1} max={0.3} step={0.01} format={(v) => signedPct(v, 0)} onChange={set('material')} />
      </section>
      <div className="grid">
        {s && (
          <section className="card">
            <div className="card-head"><h2>Recommended bid</h2></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div className="figure" style={{ fontSize: 72 }}>{eur(s.bid)}</div>
              <span className="delta"><span className="tri" />{signedPct(s.markup)} markup</span>
            </div>
            <p className="muted" style={{ margin: '14px 0 0', maxWidth: '70ch' }}>
              We won <b style={{ color: 'var(--ink)' }}>{num(s.wins)}</b> of {num(s.runs)} simulated tenders ({pct(s.win_prob)}). Expected profit <b style={{ color: 'var(--ink)' }}>{eur(s.expected_profit)}</b> per tender,
              {' '}<b style={{ color: 'var(--ink)' }}>{eur(s.profit_if_win)}</b> when we win; {pct(s.loss_if_win_prob)} of the wins lose money. Risks priced in {eur(s.priced_in)} · open risks in the simulation {s.open_risks}.
            </p>
          </section>
        )}
        {sim && <section className="card"><div className="card-head"><h2>Chance of winning vs markup</h2><span className="aside">Too low: you win but often lose money. Too high: you rarely win.</span></div>
          <MarkupCurve curve={sim.curve} best={s.markup} /></section>}
        <Competitors params={params} setParams={setParams} sim={sim} ai={ai} />
        {sim && <>
          <section className="card"><div className="card-head"><h2>What might each competitor bid?</h2><span className="aside">Bar: middle 80 % of bids · mark: median · pink: usually cheaper than us</span></div>
            <CompetitorRanges rows={sim.competitors} ourBid={s.bid} /></section>
          <div className="grid l-halves">
            <section className="card"><div className="card-head"><h2>{num(s.runs)} simulated tenders</h2></div>
              <TenderDots hist={sim.tenders} ourBid={s.bid} />
              <div className="legend"><span><i style={{ background: 'var(--green)' }} />We win</span><span><i style={{ background: 'var(--green-soft)' }} />A competitor is cheaper</span></div></section>
            <section className="card"><div className="card-head"><h2>What we earn when we win</h2></div>
              <ProfitSteps hist={sim.profit} />
              <div className="legend"><span><i style={{ background: 'var(--blue)' }} />Profit</span><span><i style={{ background: 'var(--pink)' }} />Won, but the job costs more than our bid</span></div></section>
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
    <div className="grid l-2-1" style={{ alignItems: 'start' }}>
      <section className="card">
        <div className="card-head"><h2>Questions to send</h2><span className="aside">{questions.length} questions</span></div>
        {questions.length ? questions.map((f) => (
          <div key={f.id} className="finding" style={{ gridTemplateColumns: '1fr auto' }}>
            <div><div className="meta">{f.oz ? `OZ ${f.oz} · ` : ''}{f.title}</div><p style={{ margin: '6px 0 0' }}>{f.question}</p></div>
            <span className="pill green">ask</span>
          </div>
        )) : <p className="note">No questions yet. Set a finding's action to "Ask" to add one.</p>}
      </section>
      <section className="insight" style={{ minHeight: 360 }}>
        <span className="tag"><Icon d={I.file} size={15} />Excel risk report</span>
        <div className="figure">{all.length} findings</div>
        <h3>{eur(data.summary.exposure)} at risk · {questions.length} questions{sim ? ` · bid ${eur(sim.summary.bid)}` : ''}</h3>
        <label className="field" style={{ marginTop: 16 }}><span style={{ color: 'rgba(255,255,255,.9)' }}>Deadline for questions to the client</span>
          <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
        <a className="btn big light" style={{ marginTop: 14, alignSelf: 'flex-start' }} href={api.reportUrl(data.sid, deadline)} download><Icon d={I.download} /> Download report (.xlsx)</a>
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
  const [jobs, setJobs] = useState({})
  const [params, setParams] = useState(DEFAULT_BID)
  const [sim, setSim] = useState(null)
  const sid = data?.sid

  const guard = useCallback(async (fn) => {
    setError(null)
    try { setData(await fn()) } catch (e) { setError(e.message) }
  }, [])
  const edit = (id, patch) => guard(() => api.editFinding(sid, id, patch))
  const update = (patch) => guard(() => api.settings(sid, patch))

  // AI steps run as server jobs; poll until done, keep progress and errors next to the button that started them
  const runJob = async (kind) => {
    const setJob = (j) => setJobs((all) => ({ ...all, [kind]: j }))
    setJob({ done: false, progress: 0, message: 'Starting …' })
    try {
      let job = await (kind === 'prices' ? api.aiPrices(sid, ai) : api.aiRound3(sid, ai))
      while (!job.done) {
        setJob(job)
        await new Promise((r) => setTimeout(r, 700))
        job = await api.job(job.id)
      }
      setJob(job)
      if (job.state) setData(job.state)
    } catch (e) {
      setJob({ done: true, error: e.message })
    }
  }
  const aiProps = (kind) => ({ ai, setAi, job: jobs[kind], onRun: () => runJob(kind) })

  const findingsKey = useMemo(() => (data ? JSON.stringify([data.findings, data.triage.total]) : ''), [data])
  useEffect(() => {
    if (!sid) return
    const t = setTimeout(() => { api.simulate(sid, params).then(setSim).catch((e) => setError(e.message)) }, 220)
    return () => clearTimeout(t)
  }, [sid, params, findingsKey])

  const counts = data && {
    checks: Object.entries(data.findings).filter(([k]) => data.ran[k]).flatMap(([, f]) => f).filter((f) => f.status !== 'dismissed' && f.tag !== 'flag').length,
    prices: data.triage.unpriced_count,
  }
  const current = STEPS.find((s) => s.key === step)
  const next = STEPS[STEPS.indexOf(current) + 1]

  return (
    <div className="frame">
      <header className="top">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 13V3h3v7h7v3z" fill="#fff" /></svg></span>LV Risk Check</div>
        {data && (
          <nav className="nav" aria-label="Steps">
            {STEPS.map((s) => (
              <button key={s.key} aria-current={step === s.key ? 'page' : undefined} onClick={() => setStep(s.key)}>
                {s.label}{counts[s.key] > 0 && <span className="count">{counts[s.key]}</span>}
              </button>
            ))}
          </nav>
        )}
        {data && (
          <div className="top-right">
            <button className="circle" onClick={() => { setData(null); setSim(null); setParams(DEFAULT_BID); setJobs({}) }} aria-label="Close this LV" title="Close this LV"><Icon d={I.x} /></button>
            <a className="btn" href={api.reportUrl(data.sid)} download><Icon d={I.download} size={16} /> Report</a>
          </div>
        )}
      </header>

      {error && <div className="error" role="alert">{error}</div>}

      {!data ? (
        <Start onLoaded={(d) => { setData(d); setStep('checks') }} setError={setError} />
      ) : (
        <main>
          <div className="title-row">
            <h1>{current.title}</h1>
            <div className="chips">
              <span className="chip"><Icon d={I.file} size={15} />{data.lv.file}</span>
              <span className="chip">{data.lv.project}</span>
              <span className="chip"><span className="muted">{data.lv.items} items · {data.lv.notes} notes</span></span>
              {next && <button className="btn light" onClick={() => setStep(next.key)}>Next: {next.label} <Icon d={I.arrow} size={15} /></button>}
            </div>
          </div>
          <div className="grid" style={{ gap: 16 }}>
            <Kpis data={data} sim={sim} />
            {step === 'prices' && <StepPrices data={data} update={update} aiProps={aiProps} />}
            {step === 'checks' && <StepChecks data={data} edit={edit} aiProps={aiProps} />}
            {step === 'bid' && <StepBid params={params} setParams={setParams} sim={sim} ai={ai} />}
            {step === 'report' && <StepReport data={data} sim={sim} />}
          </div>
        </main>
      )}
    </div>
  )
}
