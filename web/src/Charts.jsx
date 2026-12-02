// Hand-drawn SVG charts. Colours come from CSS variables in index.css, so the palette lives in one place.
import { useId, useState } from 'react'
import { compactEur, eur, pct, signedPct } from './format.js'

const niceMax = (v) => {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v)
}

/* € at risk through the checks as a stepped 3D funnel: one column per check, a hatched blue block per column,
   slanted faces joining the blocks. The selected column is lit and carries a bubble. */
export function Funnel({ columns, selected, onSelect }) {
  const id = useId()
  const W = 760, H = 330, top = 96, bottom = 26, n = columns.length
  const cw = W / n, bw = cw * 0.86
  const max = niceMax(Math.max(...columns.map((c) => c.value), 1) * 1.05)
  const y = (v) => top + (H - top - bottom) * (1 - v / max)
  const sel = selected ?? columns.findIndex((c, i) => i > 0 && c.value < columns[i - 1].value)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="€ at risk left after each check">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2346F5" /><stop offset=".65" stopColor="#5D7CFF" /><stop offset="1" stopColor="#C9D5FF" stopOpacity=".35" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8FA6FF" stopOpacity=".75" /><stop offset="1" stopColor="#DCE4FF" stopOpacity=".35" /></linearGradient>
        <linearGradient id={`${id}col`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#EEF2FF" stopOpacity="0" /><stop offset=".35" stopColor="#E3EAFF" /><stop offset="1" stopColor="#D5DFFF" /></linearGradient>
        <pattern id={`${id}h`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="9" stroke="#fff" strokeOpacity=".55" strokeWidth="2" /></pattern>
        <pattern id={`${id}e`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#C9CCD6" strokeWidth="1.2" /></pattern>
      </defs>
      {columns.map((c, i) => i === sel && <rect key="hl" x={i * cw} y={0} width={cw} height={H - bottom} fill={`url(#${id}col)`} rx="4" />)}
      {columns.map((c, i) => (
        <g key={c.label} onClick={() => onSelect?.(i)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
          {i > 0 && <line x1={i * cw} x2={i * cw} y1={0} y2={H - bottom} stroke="var(--line)" />}
          <text x={i * cw + 12} y={22} style={{ fontSize: 12, fill: i === sel ? 'var(--ink)' : 'var(--faint)' }}>{c.label}</text>
          <text x={i * cw + 12} y={56} style={{ fontSize: 26, letterSpacing: '-0.03em', fill: i === sel ? 'var(--ink)' : '#A9ACB4' }}>
            {c.ran ? compactEur(c.value) : '—'}</text>
        </g>
      ))}
      {columns.map((c, i) => {
        if (!c.ran) {
          return <rect key={`e${i}`} x={i * cw + 2} y={top} width={bw} height={H - top - bottom} rx="6" fill={`url(#${id}e)`} stroke="#DCDEE4" strokeDasharray="4 4" />
        }
        const x = i * cw + 2, yt = y(c.value), next = columns[i + 1]
        return (
          <g key={`b${i}`}>
            {next?.ran && <polygon points={`${x + bw},${yt} ${x + cw + 2},${y(next.value)} ${x + cw + 2},${H - bottom} ${x + bw},${H - bottom}`} fill={`url(#${id}s)`} />}
            <rect x={x} y={yt} width={bw} height={H - bottom - yt} fill={`url(#${id}f)`} />
            <rect x={x} y={yt} width={bw} height={H - bottom - yt} fill={`url(#${id}h)`} />
            {c.value > 0 && <rect x={x + bw / 2 - 14} y={yt - 9} width="28" height="5" rx="2.5" fill="#7E9BFF" />}
          </g>
        )
      })}
      <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--line-strong)" />
      {sel > 0 && columns[sel]?.ran && (() => {
        const prev = columns[sel - 1].value, cur = columns[sel].value
        const label = `${compactEur(prev - cur)} handled here · ${compactEur(cur)} left`
        const w = label.length * 6.4 + 24
        const cx = Math.min(Math.max(sel * cw + cw / 2, w / 2 + 4), W - w / 2 - 4)
        const cy = Math.min(y(cur), H - bottom) - 26
        return (
          <g>
            <rect x={cx - w / 2} y={cy - 16} width={w} height="28" rx="14" fill="#fff" stroke="var(--line)" />
            <text x={cx} y={cy + 2} textAnchor="middle" style={{ fill: 'var(--ink)', fontSize: 12 }}>{label}</text>
          </g>
        )
      })()}
    </svg>
  )
}

/* Chance of winning (blue area) and expected profit (pink step line) per markup */
export function MarkupCurve({ curve, best }) {
  const id = useId()
  const [hover, setHover] = useState(null)
  const W = 760, H = 300, l = 44, r = 66, t = 18, b = 34
  const xs = curve.markups
  const minP = Math.min(...curve.expected_profit), maxP = Math.max(...curve.expected_profit)
  const pad = (maxP - minP) * 0.1 || 1
  const x = (m) => l + ((m - xs[0]) / (xs[xs.length - 1] - xs[0])) * (W - l - r)
  const yW = (p) => t + (H - t - b) * (1 - p)
  const yP = (v) => t + (H - t - b) * (1 - (v - (minP - pad)) / (maxP - minP + 2 * pad))
  const line = curve.win_prob.map((p, i) => `${i ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${yW(p).toFixed(1)}`).join('')
  const area = `${line}L${x(xs[xs.length - 1])},${H - b}L${x(xs[0])},${H - b}Z`
  const step = curve.expected_profit.map((v, i) => {
    const px = x(xs[i]), py = yP(v)
    return i ? `H${px.toFixed(1)}V${py.toFixed(1)}` : `M${px.toFixed(1)},${py.toFixed(1)}`
  }).join('')
  const zero = yP(0)
  const bi = xs.findIndex((m) => Math.abs(m - best) < 1e-9)
  const show = hover ?? bi
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const mx = ((e.clientX - box.left) / box.width) * W
    let i = 0
    xs.forEach((m, k) => { if (Math.abs(x(m) - mx) < Math.abs(x(xs[i]) - mx)) i = k })
    setHover(i)
  }
  return (
    <div style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img"
        aria-label="Chance of winning and expected profit per markup">
        <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2346F5" stopOpacity=".22" /><stop offset="1" stopColor="#2346F5" stopOpacity="0" /></linearGradient>
          <pattern id={`${id}p`} width="6" height="6" patternUnits="userSpaceOnUse"><line x1="3" y1="0" x2="3" y2="6" stroke="#E0367F" strokeOpacity=".16" strokeWidth="2" /></pattern></defs>
        {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><line x1={l} x2={W - r} y1={yW(p)} y2={yW(p)} stroke="var(--line)" />
          <text x={l - 8} y={yW(p) + 4} textAnchor="end">{p * 100}%</text></g>)}
        {[-0.05, 0, 0.05, 0.1, 0.15, 0.2].map((m) => <text key={m} x={x(m)} y={H - 10} textAnchor="middle">{signedPct(m, 0)}</text>)}
        <path d={`${step}V${H - b}H${x(xs[0])}Z`} fill={`url(#${id}p)`} />
        <path d={area} fill={`url(#${id}a)`} />
        <path d={line} fill="none" stroke="var(--blue)" strokeWidth="2.5" />
        <path d={step} fill="none" stroke="var(--pink)" strokeWidth="2.5" strokeLinejoin="round" />
        {zero > t && zero < H - b && <><line x1={l} x2={W - r} y1={zero} y2={zero} stroke="var(--pink)" strokeDasharray="3 4" strokeOpacity=".6" />
          <text x={W - r + 8} y={zero + 4} style={{ fill: 'var(--pink)' }}>€0</text></>}
        {Math.abs(yP(maxP) - zero) > 16 && <text x={W - r + 8} y={yP(maxP) + 4} style={{ fill: 'var(--pink)' }}>{compactEur(maxP)}</text>}
        {Math.abs(yP(minP) - zero) > 16 && <text x={W - r + 8} y={yP(minP) + 4} style={{ fill: 'var(--pink)' }}>{compactEur(minP)}</text>}
        {show >= 0 && <g>
          <line x1={x(xs[show])} x2={x(xs[show])} y1={t} y2={H - b} stroke="var(--ink)" strokeDasharray="3 4" strokeOpacity=".4" />
          <circle cx={x(xs[show])} cy={yW(curve.win_prob[show])} r="5" fill="#fff" stroke="var(--blue)" strokeWidth="2.5" />
          <circle cx={x(xs[show])} cy={yP(curve.expected_profit[show])} r="5" fill="#fff" stroke="var(--pink)" strokeWidth="2.5" />
        </g>}
      </svg>
      {show >= 0 && (
        <div className="bubble" style={{ left: `${(x(xs[show]) / W) * 100}%`, top: `${(Math.min(yW(curve.win_prob[show]), yP(curve.expected_profit[show])) / H) * 100 - 3}%` }}>
          {show === bi && hover == null ? 'Recommended · ' : ''}<b>{signedPct(xs[show])}</b> · win {pct(curve.win_prob[show])} · {eur(curve.expected_profit[show])}
        </div>
      )}
      <div className="legend"><span><i style={{ background: 'var(--blue)' }} />Chance of winning</span><span><i style={{ background: 'var(--pink)' }} />Expected profit per tender</span></div>
    </div>
  )
}

/* What each competitor might bid: hatched track from the 10th to the 90th percentile, a cap at the median.
   Pink when the median undercuts our bid. */
export function CompetitorRanges({ rows, ourBid }) {
  const lo = Math.min(ourBid, ...rows.map((d) => d.p10)), hi = Math.max(ourBid, ...rows.map((d) => d.p90))
  const span = (hi - lo) * 1.08 || 1, start = lo - (hi - lo) * 0.04
  const frac = (v) => (v - start) / span
  const lane = 'calc(190px + (100% - 190px) * '
  return (
    <div style={{ position: 'relative', display: 'grid', gap: 16, paddingTop: 40 }}>
      <div style={{ position: 'absolute', left: `${lane}${frac(ourBid)})`, top: 30, bottom: 0, borderLeft: '2px dashed var(--ink)', opacity: 0.45 }} />
      <div className="bubble" style={{ left: `${lane}${frac(ourBid)})`, top: 30 }}>Our bid <b>{eur(ourBid)}</b></div>
      {rows.map((d, i) => (
        <div key={d.name} style={{ display: 'grid', gridTemplateColumns: '190px 1fr', alignItems: 'center' }}>
          <div style={{ fontSize: 14, paddingRight: 12 }}>{d.name}<div className="note">median {eur(d.p50)}</div></div>
          <div style={{ position: 'relative', height: 16, background: '#F1F1F3', borderRadius: 8 }}>
            <div className="fill" style={{ position: 'absolute', left: `${frac(d.p10) * 100}%`, width: `${((d.p90 - d.p10) / span) * 100}%`,
              '--c': d.p50 < ourBid ? 'var(--pink)' : i % 2 ? 'var(--green-2)' : 'var(--blue)' }} />
            <div style={{ position: 'absolute', left: `${frac(d.p50) * 100}%`, top: -5, width: 6, height: 26, marginLeft: -3, borderRadius: 3, background: 'var(--ink)' }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* 10,000 simulated tenders as dot columns: green where we win, pale where a competitor is cheaper */
export function TenderDots({ hist, ourBid }) {
  const W = 460, H = 210, rows = 11, l = 4, r = 4, t = 30, b = 26
  const n = hist.counts.length
  if (!n) return <p className="note">No competitor bids in the simulation.</p>
  const max = Math.max(...hist.counts, 1)
  const cw = (W - l - r) / n, rh = (H - t - b) / rows
  const dot = Math.min(cw, rh) * 0.38
  const lo = hist.edges[0], hi = hist.edges[n]
  const xOf = (v) => l + ((v - lo) / (hi - lo)) * (W - l - r)
  const bx = Math.min(Math.max(xOf(ourBid), 54), W - 54)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Simulated tenders by the competitor bid we had to beat">
      {hist.counts.map((c, k) => {
        const filled = Math.max(c ? 1 : 0, Math.round((c / max) * rows))
        const win = hist.edges[k] >= ourBid
        return Array.from({ length: filled }, (_, j) => (
          <circle key={`${k}-${j}`} cx={l + cw * (k + 0.5)} cy={H - b - (j + 0.5) * rh} r={dot} fill={win ? 'var(--green)' : 'var(--green-soft)'} />
        ))
      })}
      <line x1={xOf(ourBid)} x2={xOf(ourBid)} y1={t - 6} y2={H - b} stroke="var(--ink)" strokeDasharray="3 3" strokeOpacity=".5" />
      <rect x={bx - 54} y={0} width="108" height="24" rx="12" fill="#fff" stroke="var(--line)" />
      <text x={bx} y={16} textAnchor="middle" style={{ fill: 'var(--ink)' }}>Our bid {compactEur(ourBid)}</text>
      {[lo, (lo + hi) / 2, hi].map((v, i) => <text key={i} x={xOf(v)} y={H - 6} textAnchor={['start', 'middle', 'end'][i]}>{compactEur(v)}</text>)}
    </svg>
  )
}

/* Profit in won tenders: thin stripes under a step outline, pink where the win loses money */
export function ProfitSteps({ hist }) {
  const W = 460, H = 210, l = 4, r = 4, t = 14, b = 26
  const n = hist.counts.length
  if (!n) return <p className="note">We win no simulated tender at this markup.</p>
  const max = Math.max(...hist.counts, 1)
  const bw = (W - l - r) / n
  const lo = hist.edges[0], hi = hist.edges[n]
  const xOf = (v) => l + ((v - lo) / (hi - lo)) * (W - l - r)
  const y = (c) => H - b - ((H - t - b) * c) / max
  const outline = hist.counts.map((c, k) => (k ? `V${y(c).toFixed(1)}H${(l + (k + 1) * bw).toFixed(1)}` : `M${l},${y(c).toFixed(1)}H${(l + bw).toFixed(1)}`)).join('')
  const lossLine = hist.counts.map((c, k) => (hist.edges[k + 1] <= 0 ? `M${(l + k * bw).toFixed(1)},${y(c).toFixed(1)}H${(l + (k + 1) * bw).toFixed(1)}` : '')).join('')
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profit in won tenders">
      {hist.counts.map((c, k) => {
        const loss = hist.edges[k + 1] <= 0
        const x0 = l + k * bw
        return Array.from({ length: Math.max(1, Math.floor(bw / 3)) }, (_, j) => (
          <line key={`${k}-${j}`} x1={x0 + 1.5 + j * 3} x2={x0 + 1.5 + j * 3} y1={y(c)} y2={H - b}
            stroke={loss ? 'var(--pink)' : 'var(--blue)'} strokeOpacity=".25" strokeWidth="1.4" />
        ))
      })}
      <path d={outline} fill="none" stroke="var(--blue)" strokeWidth="2" />
      {lossLine && <path d={lossLine} stroke="var(--pink)" strokeWidth="2.5" fill="none" />}
      {lo < 0 && hi > 0 && <><line x1={xOf(0)} x2={xOf(0)} y1={t} y2={H - b} stroke="var(--ink)" strokeOpacity=".5" />
        <text x={xOf(0) + 5} y={t + 10} style={{ fill: 'var(--ink)' }}>€0</text></>}
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="var(--line-strong)" />
      {[lo, (lo + hi) / 2, hi].map((v, i) => <text key={i} x={xOf(v)} y={H - 6} textAnchor={['start', 'middle', 'end'][i]}>{compactEur(v)}</text>)}
    </svg>
  )
}

/* Small dot cluster for KPI cards: the share of dots that is filled */
export function MiniDots({ share, colour = 'var(--green)', soft = 'var(--green-soft)' }) {
  const heights = [2, 3, 2, 4, 5, 4, 3, 2, 2]
  const total = heights.reduce((a, h) => a + h, 0)
  const on = Math.round(Math.min(Math.max(share, 0), 1) * total)
  let k = 0
  return (
    <svg width={heights.length * 13} height="68" viewBox={`0 0 ${heights.length * 13} 68`} aria-hidden="true">
      {heights.map((h, c) => Array.from({ length: h }, (_, j) => {
        const lit = k++ < on
        return <circle key={`${c}-${j}`} cx={c * 13 + 6.5} cy={68 - 6.5 - j * 12.5} r="5" fill={lit ? colour : soft} />
      }))}
    </svg>
  )
}
