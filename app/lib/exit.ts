// The core idea: a wallet shows a "paper" value (balance x price). For long-tail
// tokens the money you can actually get out is smaller, sometimes much smaller.
// This module prices every holding both ways and explains the gap.
import { lastDataSource, LiquidityEvent, liquidityEvents, PoolLite, poolTrades, TokenInfo, tokenInfo, TokenMarket, tokensMulti, topHolders, Holder, Trade, trendingTokens, walletBalances } from './cg'
import { quote, JupQuote } from './jup'
import { holdingsFromRpc } from './rpc'
import { USDC_MINT, USDT_MINT, WSOL_MINT } from './config'

export type Door = 'open' | 'narrowing' | 'closing' | 'unknown'

export type HoldingRow = {
  mint: string
  symbol: string
  name: string
  image: string | null
  decimals: number
  amount: number
  rawAmount: string
  priceUsd: number | null
  paperUsd: number
  reserveUsd: number
  volume24: number
  pools: PoolLite[]
  exitUsd: number | null
  haircutPct: number | null
  impactPct: number | null
  route: string[]
  quoteStatus: 'ok' | 'no-route' | 'error' | 'skipped' | 'stable'
  door: Door
  reasons: string[]
  safeSellUsd: number
}

export type BagReport = {
  owner: string
  rows: HoldingRow[]
  dust: number
  paperUsd: number
  exitUsd: number
  haircutUsd: number
  source: string
  holdingsSource: 'coingecko-wallet' | 'solana-rpc' | 'demo'
  // token accounts left out of a very large wallet read over RPC
  truncated: number
  ts: number
}

const MIN_PAPER_USD = 1
const MAX_QUOTED = 25
// Without the Coingecko wallet API (which ranks holdings), a wallet read over
// RPC is priced in batches of 30; cap it so huge protocol wallets stay usable.
const MAX_RPC_MINTS = 300

// The demo bag: a hypothetical position in each of today's trending Solana
// tokens (Coingecko trending pools), priced and exit-quoted like a real wallet.
export const DEMO_BAG = 'demo:trending'
export const DEMO_POSITION_USD = 1000
const DEMO_TOKENS = 10

// For a constant-product pool holding R dollars on each side, selling x dollars
// moves the price by about x / (R + x). Summing over the token's pools, about
// 0.5% of total reserve (both sides) can be sold for roughly 1% impact.
export function safeSellUsd(reserveUsd: number) {
  return reserveUsd * 0.005
}

export function judgeDoor(r: Pick<HoldingRow, 'haircutPct' | 'quoteStatus' | 'paperUsd' | 'reserveUsd'>, extra?: { removedUsd24?: number | null; sellBuyRatio?: number | null; top10Pct?: number | null; mintAuthority?: string | null }) {
  const reasons: string[] = []
  let door: Door = 'open'
  const bump = (d: Door) => {
    const order: Door[] = ['unknown', 'open', 'narrowing', 'closing']
    if (order.indexOf(d) > order.indexOf(door)) door = d
  }
  if (r.quoteStatus === 'stable') return { door: 'open' as Door, reasons: ['Already in USDC'] }
  if (r.quoteStatus === 'no-route') {
    bump('closing')
    reasons.push('No swap route back to USDC right now')
  } else if (r.quoteStatus === 'error' || r.quoteStatus === 'skipped') {
    door = 'unknown'
    reasons.push('Exit not quoted')
  }
  if (r.haircutPct != null) {
    if (r.haircutPct >= 15) {
      bump('closing')
      reasons.push(`Selling it all loses ${r.haircutPct.toFixed(1)}% to price impact`)
    } else if (r.haircutPct >= 3) {
      bump('narrowing')
      reasons.push(`Selling it all loses ${r.haircutPct.toFixed(1)}% to price impact`)
    }
  }
  if (r.reserveUsd > 0) {
    const share = (r.paperUsd / r.reserveUsd) * 100
    if (share >= 10) {
      bump('closing')
      reasons.push(`Your position is ${share.toFixed(0)}% of all pool liquidity`)
    } else if (share >= 2) {
      bump('narrowing')
      reasons.push(`Your position is ${share.toFixed(1)}% of all pool liquidity`)
    }
  } else {
    bump('closing')
    reasons.push('No DEX liquidity found')
  }
  if (extra?.removedUsd24 != null && r.reserveUsd > 0) {
    const pctRemoved = (extra.removedUsd24 / (r.reserveUsd + extra.removedUsd24)) * 100
    if (pctRemoved >= 30) {
      bump('closing')
      reasons.push(`${pctRemoved.toFixed(0)}% of liquidity was pulled in 24h`)
    } else if (pctRemoved >= 10) {
      bump('narrowing')
      reasons.push(`${pctRemoved.toFixed(0)}% of liquidity was pulled in 24h`)
    }
  }
  if (extra?.sellBuyRatio != null && extra.sellBuyRatio >= 2) {
    bump('narrowing')
    reasons.push(`Recent sells are ${extra.sellBuyRatio.toFixed(1)}x the buys`)
  }
  if (extra?.top10Pct != null && extra.top10Pct >= 60) {
    bump('narrowing')
    reasons.push(`Top 10 wallets hold ${extra.top10Pct.toFixed(0)}% of supply`)
  }
  if (extra?.mintAuthority === 'yes') {
    bump('narrowing')
    reasons.push('Mint authority is still live (supply can grow)')
  }
  if (!reasons.length) reasons.push('Full exit costs under 3% and liquidity is deep')
  return { door, reasons }
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++
        out[k] = await fn(items[k])
      }
    }),
  )
  return out
}

export async function exitQuote(mint: string, rawAmount: string, paperUsd: number): Promise<Pick<HoldingRow, 'exitUsd' | 'haircutPct' | 'impactPct' | 'route' | 'quoteStatus'> & { quote?: JupQuote }> {
  if (mint === USDC_MINT) return { exitUsd: paperUsd, haircutPct: 0, impactPct: 0, route: [], quoteStatus: 'stable' }
  try {
    const q = await quote({ inputMint: mint, amount: rawAmount, slippageBps: 100 })
    if (!q) return { exitUsd: 0, haircutPct: paperUsd > 0 ? 100 : null, impactPct: null, route: [], quoteStatus: 'no-route' }
    const exitUsd = Number(q.outAmount) / 1e6
    const haircutPct = paperUsd > 0 ? Math.max(0, (1 - exitUsd / paperUsd) * 100) : null
    return {
      exitUsd,
      haircutPct,
      impactPct: Number(q.priceImpactPct) * 100,
      route: [...new Set(q.routePlan.map((p) => p.swapInfo.label))],
      quoteStatus: 'ok',
      quote: q,
    }
  } catch {
    return { exitUsd: null, haircutPct: null, impactPct: null, route: [], quoteStatus: 'error' }
  }
}

type BaseHolding = { mint: string; amount: number; rawAmount: string; decimals: number; symbol?: string; name?: string }

export async function buildBag(owner: string, onProgress?: (msg: string) => void): Promise<BagReport> {
  if (owner === DEMO_BAG) return buildDemoBag(onProgress)
  onProgress?.('Reading holdings')
  let base: BaseHolding[] = []
  let holdingsSource: BagReport['holdingsSource'] = 'coingecko-wallet'
  let truncated = 0
  const fromCg = await walletBalances(owner).catch(() => null)
  if (fromCg && fromCg.length) {
    base = fromCg.map((h) => ({ mint: h.mint, amount: h.amount, rawAmount: h.rawAmount, decimals: h.decimals, symbol: h.symbol, name: h.name }))
  } else {
    holdingsSource = 'solana-rpc'
    base = await holdingsFromRpc(owner)
    if (base.length > MAX_RPC_MINTS) {
      truncated = base.length - MAX_RPC_MINTS
      base = base.slice(0, MAX_RPC_MINTS)
    }
  }
  onProgress?.(`Pricing ${base.length} tokens with Coingecko`)
  const markets: Record<string, TokenMarket> = base.length ? await tokensMulti(base.map((b) => b.mint)) : {}
  return priceBag(owner, base, markets, holdingsSource, truncated, onProgress)
}

async function buildDemoBag(onProgress?: (msg: string) => void): Promise<BagReport> {
  onProgress?.('Reading Coingecko trending pools')
  const skip = new Set([WSOL_MINT, USDC_MINT, USDT_MINT])
  const picks = (await trendingTokens()).filter((t) => !skip.has(t.mint)).slice(0, DEMO_TOKENS)
  onProgress?.(`Pricing ${picks.length} trending tokens with Coingecko`)
  const markets = await tokensMulti(picks.map((t) => t.mint))
  const base: BaseHolding[] = []
  for (const t of picks) {
    const m = markets[t.mint]
    if (!m?.priceUsd || m.decimals == null) continue
    const amount = DEMO_POSITION_USD / m.priceUsd
    const raw = BigInt(Math.floor(amount * 10 ** m.decimals))
    if (raw <= 0n) continue
    base.push({ mint: t.mint, amount: Number(raw) / 10 ** m.decimals, rawAmount: raw.toString(), decimals: m.decimals, symbol: m.symbol, name: m.name })
  }
  return priceBag(DEMO_BAG, base, markets, 'demo', 0, onProgress)
}

async function priceBag(owner: string, base: BaseHolding[], markets: Record<string, TokenMarket>, holdingsSource: BagReport['holdingsSource'], truncated: number, onProgress?: (msg: string) => void): Promise<BagReport> {

  const rows: HoldingRow[] = base.map((b) => {
    const m = markets[b.mint]
    const priceUsd = m?.priceUsd ?? null
    const paperUsd = priceUsd != null ? priceUsd * b.amount : 0
    return {
      mint: b.mint,
      symbol: m?.symbol ?? b.symbol ?? b.mint.slice(0, 4),
      name: m?.name ?? b.name ?? 'Unknown token',
      image: m?.image ?? null,
      decimals: b.decimals,
      amount: b.amount,
      rawAmount: b.rawAmount,
      priceUsd,
      paperUsd,
      reserveUsd: m?.reserveUsd ?? 0,
      volume24: m?.volume24 ?? 0,
      pools: m?.pools ?? [],
      exitUsd: null,
      haircutPct: null,
      impactPct: null,
      route: [],
      quoteStatus: 'skipped',
      door: 'unknown',
      reasons: [],
      safeSellUsd: safeSellUsd(m?.reserveUsd ?? 0),
    }
  })

  const priced = rows.filter((r) => r.paperUsd >= MIN_PAPER_USD).sort((a, b) => b.paperUsd - a.paperUsd)
  const dust = rows.length - priced.length
  const toQuote = priced.slice(0, MAX_QUOTED)
  onProgress?.(`Asking Jupiter what ${toQuote.length} exits would pay`)
  await pool(toQuote, 3, async (r) => {
    Object.assign(r, await exitQuote(r.mint, r.rawAmount, r.paperUsd))
    delete (r as any).quote
  })
  for (const r of priced) Object.assign(r, judgeDoor(r))

  const quoted = priced.filter((r) => r.exitUsd != null)
  const paperUsd = priced.reduce((s, r) => s + r.paperUsd, 0)
  const exitUsd = quoted.reduce((s, r) => s + (r.exitUsd ?? 0), 0) + priced.filter((r) => r.exitUsd == null).reduce((s, r) => s + r.paperUsd, 0)
  priced.sort((a, b) => b.paperUsd - (b.exitUsd ?? b.paperUsd) - (a.paperUsd - (a.exitUsd ?? a.paperUsd)) || b.paperUsd - a.paperUsd)
  return {
    owner,
    rows: priced,
    dust,
    paperUsd,
    exitUsd,
    haircutUsd: Math.max(0, paperUsd - exitUsd),
    source: lastDataSource(),
    holdingsSource,
    truncated,
    ts: Date.now(),
  }
}

export type TokenReport = {
  market: TokenMarket | null
  info: TokenInfo | null
  trades: Trade[]
  sellUsd: number
  buyUsd: number
  removes: LiquidityEvent[] | null
  adds: LiquidityEvent[] | null
  removedUsd24: number | null
  holders: Holder[] | null
  source: string
}

export async function buildTokenReport(mint: string): Promise<TokenReport> {
  const markets = await tokensMulti([mint])
  const market = markets[mint] ?? null
  const top = market?.pools.slice(0, 3) ?? []
  const [info, trades, events, holders] = await Promise.all([
    tokenInfo(mint).catch(() => null),
    top[0] ? poolTrades(top[0].address).catch(() => [] as Trade[]) : Promise.resolve([] as Trade[]),
    Promise.all(top.map((p) => liquidityEvents(p.address).catch(() => null))),
    topHolders(mint).catch(() => null),
  ])
  const sellUsd = trades.filter((t) => t.kind === 'sell').reduce((s, t) => s + t.usd, 0)
  const buyUsd = trades.filter((t) => t.kind === 'buy').reduce((s, t) => s + t.usd, 0)
  let removes: LiquidityEvent[] | null = null
  let adds: LiquidityEvent[] | null = null
  let removedUsd24: number | null = null
  if (events.some((e) => e !== null)) {
    const all = events.flatMap((e) => e ?? [])
    const dayAgo = Date.now() - 86400_000
    removes = all.filter((e) => e.kind === 'remove').sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
    adds = all.filter((e) => e.kind === 'add')
    removedUsd24 = removes.filter((e) => Date.parse(e.ts) >= dayAgo).reduce((s, e) => s + e.usd, 0) - adds.filter((e) => Date.parse(e.ts) >= dayAgo).reduce((s, e) => s + e.usd, 0)
    removedUsd24 = Math.max(0, removedUsd24)
  }
  return { market, info, trades, sellUsd, buyUsd, removes, adds, removedUsd24, holders, source: lastDataSource() }
}
