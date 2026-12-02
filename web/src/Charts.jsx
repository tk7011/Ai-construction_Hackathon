// Hand-drawn SVG charts in the Floodlit palette. Colours come from CSS variables so the theme lives in one place.
import { useId, useMemo, useState } from 'react'
import { compactEur, eur, num, pct, signedPct } from './format.js'

const VIS = 'var(--vis)'
const ORANGE = 'var(--orange)'
const RED = 'var(--red)'
const LINE = 'var(--line)'
const RAISED = 'var(--raised)'
const TEXT = 'var(--text)'

function Hatch({ id, color, bg = 'transparent' }) {
  return (
    <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="7" height="7" fill={bg} />
      <line x1="0" y1="0" x2="0" y2="7" stroke={color} strokeWidth="3" />
    </pattern>
  )
}

const niceMax = (v) => {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v)
}

/* € at risk left open after each check: tall rounded bars, lime while open, hatched where the round has not run */
export function BurnDown({ data }) {
  const id = useId()
  const W = 560, H = 260, top = 34, bottom = 46, gap = 18
  const max = niceMax(Math.max(...data.map((d) => d.value), 1))
  const bw = (W - gap * (data.length - 1)) / data.length
  const y = (v) => top + (H - top - bottom) * (1 - v / max)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="€ at risk left open after each check">
      <defs><Hatch id={`${id}h`} color="#33383E" bg="#24272B" /></defs>
      {data.map((d, i) => {
        const x = i * (bw + gap)
        const h = H - bottom - y(d.value)
        return (
          <g key={d.label}>
            <rect x={x} y={top} width={bw} height={H - top - bottom} rx="14" fill={RAISED} />
            {d.ran ? (
              h > 0 && <rect className="bar-anim" x={x} y={y(d.value)} width={bw} height={Math.max(h, 14)} rx="14" fill={i === 0 ? TEXT : VIS} />
            ) : (
              <rect x={x} y={top} width={bw} height={H - top - bottom} rx="14" fill={`url(#${id}h)`} />
            )}
            <text x={x + bw / 2} y={d.ran ? Math.min(y(d.value), H - bottom) - 10 : top + 22} textAnchor="middle"
              style={{ fill: d.ran ? 'var(--text)' : 'var(--muted)', fontWeight: 700, fontSize: 14 }}>
              {d.ran ? compactEur(d.value) : 'not run'}
            </text>
            <text x={x + bw / 2} y={H - bottom + 22} textAnchor="middle">{d.label.replace('After ', '')}</text>
          </g>
        )
      })}
    </svg>
  )
}

/* Chance of winning (lime) and expected profit (orange) per markup, recommended markup marked */
export function MarkupCurve({ curve, best }) {
  const [hover, setHover] = useState(null)
  const W = 760, H = 300, l = 46, r = 70, t = 20, b = 40
  const xs = curve.markups
  const minP = Math.min(...curve.expected_profit), maxP = Math.max(...curve.expected_profit)
  const pad = (maxP - minP) * 0.08 || 1
  const x = (m) => l + ((m - xs[0]) / (xs[xs.length - 1] - xs[0])) * (W - l - r)
  const yW = (p) => t + (H - t - b) * (1 - p)
  const yP = (v) => t + (H - t - b) * (1 - (v - (minP - pad)) / (maxP - minP + 2 * pad))
  const path = (ys) => ys.map((v, i) => `${i ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${v.toFixed(1)}`).join('')
  const winPath = path(curve.win_prob.map(yW))
  const profitPath = path(curve.expected_profit.map(yP))
  const zero = yP(0)
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const mx = ((e.clientX - box.left) / box.width) * W
    let i = 0
    xs.forEach((m, k) => { if (Math.abs(x(m) - mx) < Math.abs(x(xs[i]) - mx)) i = k })
    setHover(i)
  }
  return (
    <div style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)}
        role="img" aria-label="Chance of winning and expected profit per markup">
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}><line className="tick" x1={l} x2={W - r} y1={yW(p)} y2={yW(p)} strokeDasharray="2 6" />
            <text x={l - 10} y={yW(p) + 4} textAnchor="end">{p * 100}%</text></g>
        ))}
        {zero > t && zero < H - b && <g><line x1={l} x2={W - r} y1={zero} y2={zero} stroke={ORANGE} strokeOpacity=".35" />
          <text x={W - r + 10} y={zero + 4} style={{ fill: 'var(--orange)' }}>€0</text></g>}
        {Math.abs(yP(maxP) - zero) > 16 && <text x={W - r + 10} y={yP(maxP) + 4} style={{ fill: 'var(--orange)' }}>{compactEur(maxP)}</text>}
        {Math.abs(yP(minP) - zero) > 16 && <text x={W - r + 10} y={yP(minP) + 4} style={{ fill: 'var(--orange)' }}>{compactEur(minP)}</text>}
        {[-0.05, 0, 0.05, 0.1, 0.15, 0.2].map((m) => <text key={m} x={x(m)} y={H - 14} textAnchor="middle">{signedPct(m, 0)}</text>)}
        <line x1={x(best)} x2={x(best)} y1={t - 6} y2={H - b} stroke={TEXT} strokeDasharray="4 5" />
        <path d={winPath} fill="none" stroke={VIS} strokeWidth="3" strokeLinejoin="round" />
        <path d={profitPath} fill="none" stroke={ORANGE} strokeWidth="3" strokeLinejoin="round" />
        {hover != null && <g>
          <line x1={x(xs[hover])} x2={x(xs[hover])} y1={t} y2={H - b} stroke={LINE} />
          <circle cx={x(xs[hover])} cy={yW(curve.win_prob[hover])} r="6" fill={VIS} stroke="var(--panel)" strokeWidth="3" />
          <circle cx={x(xs[hover])} cy={yP(curve.expected_profit[hover])} r="6" fill={ORANGE} stroke="var(--panel)" strokeWidth="3" />
        </g>}
      </svg>
      {hover != null && (
        <div className="tooltip" style={{ left: `${(x(xs[hover]) / W) * 100}%`, top: `${(t / H) * 100}%` }}>
          <b>Markup {signedPct(xs[hover])}</b> · win {pct(curve.win_prob[hover])} · expected {eur(curve.expected_profit[hover])}
        </div>
      )}
      <div className="legend"><span><i style={{ background: 'var(--vis)' }} />Chance of winning</span>
        <span><i style={{ background: 'var(--orange)' }} />Expected profit per tender</span>
        <span><i style={{ background: 'var(--text)' }} />Recommended {signedPct(best)}</span></div>
    </div>
  )
}

/* What each competitor might bid: pill from the 10th to the 90th percentile, dot at the median, our bid as a line */
export function CompetitorRanges({ rows, ourBid }) {
  const W = 760, l = 170, r = 24, rowH = 44, t = 34
  const H = t + rows.length * rowH + 34
  const lo = Math.min(ourBid, ...rows.map((d) => d.p10)), hi = Math.max(ourBid, ...rows.map((d) => d.p90))
  const span = hi - lo || 1
  const x = (v) => l + ((v - (lo - span * 0.04)) / (span * 1.08)) * (W - l - r)
  const ticks = Array.from({ length: 5 }, (_, i) => lo + (span * i) / 4)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Simulated bid range per competitor">
      {ticks.map((v) => <g key={v}><line className="tick" x1={x(v)} x2={x(v)} y1={t - 10} y2={H - 30} strokeDasharray="2 6" />
        <text x={x(v)} y={H - 10} textAnchor="middle">{compactEur(v)}</text></g>)}
      {rows.map((d, i) => {
        const cy = t + i * rowH + rowH / 2
        const below = d.p50 < ourBid
        return (
          <g key={d.name}>
            <text x={0} y={cy + 4} style={{ fill: 'var(--text)', fontSize: 13 }}>{d.name}</text>
            <text x={l - 14} y={cy + 4} textAnchor="end" style={{ fontWeight: 700, fill: 'var(--text)', fontSize: 13 }}>{compactEur(d.p50)}</text>
            <rect x={x(d.p10)} y={cy - 14} width={Math.max(x(d.p90) - x(d.p10), 28)} height="28" rx="14" fill={below ? ORANGE : '#34383F'} opacity={below ? 0.9 : 1} />
            <circle cx={x(d.p50)} cy={cy} r="8" fill={TEXT} stroke="var(--panel)" strokeWidth="3" />
          </g>
        )
      })}
      <line x1={x(ourBid)} x2={x(ourBid)} y1={t - 18} y2={H - 30} stroke={VIS} strokeWidth="2.5" />
      <rect x={x(ourBid) - 62} y={0} width="124" height="26" rx="13" fill={VIS} />
      <text x={x(ourBid)} y={17} textAnchor="middle" style={{ fill: 'var(--vis-ink)', fontWeight: 800, fontSize: 13 }}>Our bid {compactEur(ourBid)}</text>
    </svg>
  )
}

/* 10,000 simulated tenders as a dot matrix: one column per price band, lime where we win */
export function TenderDots({ hist, ourBid, award }) {
  const W = 460, H = 230, l = 10, r = 10, t = 10, b = 34, rows = 12
  const n = hist.counts.length
  const max = Math.max(...hist.counts, 1)
  const cw = (W - l - r) / n
  const dot = Math.min(cw * 0.36, (H - t - b) / rows / 2.4)
  const ticks = useMemo(() => {
    if (!n) return []
    const lo = hist.edges[0], hi = hist.edges[n]
    return Array.from({ length: 3 }, (_, i) => lo + ((hi - lo) * i) / 2)
  }, [hist, n])
  if (!n) return <p className="note">No competitor bids in the simulation.</p>
  const xOf = (v) => l + ((v - hist.edges[0]) / (hist.edges[n] - hist.edges[0])) * (W - l - r)
  const wins = (k) => (award === 'second_lowest' ? hist.edges[k] >= ourBid : hist.edges[k] >= ourBid)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Simulated tenders by the competitor bid we had to beat">
      {hist.counts.map((c, k) => {
        const filled = Math.round((c / max) * rows)
        const win = wins(k)
        return Array.from({ length: rows }, (_, j) => (
          <circle key={`${k}-${j}`} cx={l + cw * (k + 0.5)} cy={H - b - (j + 0.5) * ((H - t - b) / rows)} r={dot}
            fill={j < filled ? (win ? VIS : TEXT) : RAISED} opacity={j < filled ? (win ? 1 : 0.55) : 1} />
        ))
      })}
      <line x1={xOf(ourBid)} x2={xOf(ourBid)} y1={t} y2={H - b + 4} stroke={ORANGE} strokeWidth="2.5" strokeDasharray="5 4" />
      {ticks.map((v) => <text key={v} x={Math.min(Math.max(xOf(v), 30), W - 30)} y={H - 10} textAnchor="middle">{compactEur(v)}</text>)}
    </svg>
  )
}

/* Profit in the tenders we win: hatched red where we won but lost money (the winner's curse) */
export function ProfitBars({ hist }) {
  const id = useId()
  const W = 460, H = 230, l = 10, r = 10, t = 10, b = 34
  const n = hist.counts.length
  if (!n) return <p className="note">We win no simulated tender at this markup.</p>
  const max = Math.max(...hist.counts, 1)
  const bw = (W - l - r) / n
  const lo = hist.edges[0], hi = hist.edges[n]
  const xOf = (v) => l + ((v - lo) / (hi - lo)) * (W - l - r)
  const ticks = Array.from({ length: 3 }, (_, i) => lo + ((hi - lo) * i) / 2)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profit in won tenders">
      <defs><Hatch id={`${id}r`} color="var(--red)" bg="rgba(255,95,82,.25)" /></defs>
      {hist.counts.map((c, k) => {
        const h = ((H - t - b) * c) / max
        const loss = hist.edges[k + 1] <= 0
        return <rect key={k} x={l + k * bw + 1.5} y={H - b - h} width={Math.max(bw - 3, 1)} height={h} rx={Math.min(4, bw / 3)}
          fill={loss ? `url(#${id}r)` : VIS} />
      })}
      {lo < 0 && hi > 0 && <g><line x1={xOf(0)} x2={xOf(0)} y1={t} y2={H - b + 4} stroke={TEXT} strokeWidth="1.5" />
        <text x={xOf(0) - 6} y={t + 12} textAnchor="end" style={{ fill: 'var(--text)' }}>€0</text></g>}
      {ticks.map((v) => <text key={v} x={Math.min(Math.max(xOf(v), 30), W - 30)} y={H - 10} textAnchor="middle">{compactEur(v)}</text>)}
    </svg>
  )
}

/* Step 1: where the money is — every priced item as a segment, focus items lit */
export function ValueStrip({ rows, total }) {
  const priced = rows.filter((r) => r.value).sort((a, b) => b.value - a.value)
  if (!priced.length || !total) return null
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, height: 56 }}>
        {priced.map((r) => (
          <div key={r.oz} title={`${r.oz} ${r.short_text}: ${eur(r.value)}`}
            style={{ flex: `${r.value} 1 0`, minWidth: 6, borderRadius: 14, background: r.focus ? 'var(--vis)' : 'var(--raised)',
              display: 'flex', alignItems: 'flex-end', padding: '0 10px 8px', overflow: 'hidden', color: r.focus ? 'var(--vis-ink)' : 'var(--muted)', fontSize: 12, fontWeight: 700 }}>
            {r.value / total > 0.12 ? `${r.oz} · ${num((r.value / total) * 100)} %` : ''}
          </div>
        ))}
      </div>
      <div className="legend"><span><i style={{ background: 'var(--vis)' }} />Items carrying 80 % of the value</span>
        <span><i style={{ background: 'var(--raised)' }} />Rest</span></div>
    </div>
  )
}
