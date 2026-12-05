export function usd(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (n == null || !isFinite(n)) return '-'
  const abs = Math.abs(n)
  if (opts.compact && abs >= 1000) {
    const units: [number, string][] = [
      [1e9, 'B'],
      [1e6, 'M'],
      [1e3, 'K'],
    ]
    for (const [v, s] of units) if (abs >= v) return `${n < 0 ? '-' : ''}$${(abs / v).toFixed(abs / v >= 100 ? 0 : 1)}${s}`
  }
  if (abs >= 1) return `${n < 0 ? '-' : ''}$${abs.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  if (abs === 0) return '$0.00'
  return `${n < 0 ? '-' : ''}$${price(abs)}`
}

export function price(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '-'
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 })
  if (n === 0) return '0'
  const digits = Math.max(2, -Math.floor(Math.log10(n)) + 3)
  return n.toFixed(Math.min(digits, 14))
}

export function amount(n: number): string {
  if (!isFinite(n)) return '-'
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K'
  if (n >= 1) return n.toFixed(2)
  return n.toPrecision(3)
}

export function pct(n: number | null | undefined, digits = 1): string {
  if (n == null || !isFinite(n)) return '-'
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`
}

export function short(addr: string, n = 4): string {
  return addr.length > 2 * n + 1 ? `${addr.slice(0, n)}...${addr.slice(-n)}` : addr
}

export function ago(ts: number | string): string {
  const t = typeof ts === 'string' ? Date.parse(ts) : ts
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}
