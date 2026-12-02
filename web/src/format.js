const eur0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
export const eur = (v) => (v == null || Number.isNaN(v) ? '–' : `${v < 0 ? '−' : ''}€${eur0.format(Math.abs(v))}`)
export const num = (v, d = 0) => (v == null ? '–' : new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v))
export const pct = (v, d = 0) => (v == null ? '–' : `${num(v * 100, d)} %`)
export const signedPct = (v, d = 1) => (v == null ? '–' : `${v >= 0 ? '+' : '−'}${num(Math.abs(v) * 100, d)} %`)
export const compactEur = (v) => {
  const a = Math.abs(v)
  const s = a >= 1e6 ? `${num(a / 1e6, 1)}M` : a >= 1e4 ? `${num(a / 1e3, 0)}k` : eur0.format(a)
  return `${v < 0 ? '−' : ''}€${s}`
}
