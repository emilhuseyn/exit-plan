// CoinGecko API client. Every call goes through our proxy, which holds the key.
import { APP_TOKEN, PROXY_URL, WSOL_MINT } from './config'

export type DataSource = 'coingecko-pro' | 'coingecko-demo' | 'geckoterminal-public' | 'coingecko-public' | string

let lastSource: DataSource = ''
export function lastDataSource() {
  return lastSource
}

export class CgError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

async function cg<T = any>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams({ p: path })
  for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v))
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${PROXY_URL}/api/cg?${qs.toString()}`, {
        headers: APP_TOKEN ? { 'x-app-token': APP_TOKEN } : {},
      })
      lastSource = r.headers.get('x-data-source') ?? lastSource
      if (r.status === 429) {
        await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)))
        continue
      }
      if (!r.ok) throw new CgError(r.status, `CoinGecko ${r.status} on ${path.split('/').slice(0, 5).join('/')}`)
      return (await r.json()) as T
    } catch (e) {
      lastErr = e
      if (e instanceof CgError && e.status !== 502 && e.status !== 504) throw e
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('CoinGecko request failed')
}

const num = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return isFinite(n) ? n : null
}

export type PoolLite = {
  address: string
  name: string
  dex: string
  reserveUsd: number
  baseMint: string
  quoteMint: string
  createdAt: string | null
  buys24: number
  sells24: number
  volume24: number
  change1h: number | null
  change24h: number | null
}

export type TokenMarket = {
  mint: string
  symbol: string
  name: string
  decimals: number
  image: string | null
  priceUsd: number | null
  reserveUsd: number
  volume24: number
  mcapUsd: number | null
  fdvUsd: number | null
  coingeckoId: string | null
  pools: PoolLite[]
}

function parsePool(p: any): PoolLite {
  const a = p.attributes ?? {}
  const rel = p.relationships ?? {}
  const strip = (id?: string) => (id ? id.replace(/^solana_/, '') : '')
  return {
    address: a.address,
    name: a.name,
    dex: rel.dex?.data?.id ?? '',
    reserveUsd: num(a.reserve_in_usd) ?? 0,
    baseMint: strip(rel.base_token?.data?.id),
    quoteMint: strip(rel.quote_token?.data?.id),
    createdAt: a.pool_created_at ?? null,
    buys24: a.transactions?.h24?.buys ?? 0,
    sells24: a.transactions?.h24?.sells ?? 0,
    volume24: num(a.volume_usd?.h24) ?? 0,
    change1h: num(a.price_change_percentage?.h1),
    change24h: num(a.price_change_percentage?.h24),
  }
}

// /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools
export async function tokensMulti(mints: string[]): Promise<Record<string, TokenMarket>> {
  const out: Record<string, TokenMarket> = {}
  const uniq = [...new Set(mints)]
  let failed = 0
  let firstErr: unknown
  for (let i = 0; i < uniq.length; i += 30) {
    const chunk = uniq.slice(i, i + 30)
    // One rate-limited chunk should not blank a whole 300-token bag: skip it, keep the rest.
    let j: any
    try {
      j = await cg(`/onchain/networks/solana/tokens/multi/${chunk.join(',')}`, { include: 'top_pools' })
    } catch (e) {
      failed++
      firstErr ??= e
      continue
    }
    const pools: Record<string, PoolLite> = {}
    for (const inc of j.included ?? []) if (inc.type === 'pool') pools[inc.id] = parsePool(inc)
    for (const d of j.data ?? []) {
      const a = d.attributes
      const topIds: string[] = (d.relationships?.top_pools?.data ?? []).map((x: any) => x.id)
      out[a.address] = {
        mint: a.address,
        symbol: a.symbol,
        name: a.name,
        decimals: a.decimals,
        image: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
        priceUsd: num(a.price_usd),
        reserveUsd: num(a.total_reserve_in_usd) ?? 0,
        volume24: num(a.volume_usd?.h24) ?? 0,
        mcapUsd: num(a.market_cap_usd),
        fdvUsd: num(a.fdv_usd),
        coingeckoId: a.coingecko_coin_id ?? null,
        pools: topIds.map((id) => pools[id]).filter(Boolean),
      }
    }
  }
  if (failed && !Object.keys(out).length) throw firstErr instanceof Error ? firstErr : new Error('CoinGecko request failed')
  return out
}

export type TokenInfo = {
  gtScore: number | null
  mintAuthority: string | null
  freezeAuthority: string | null
  holdersCount: number | null
  top10Pct: number | null
  isHoneypot: string | null
  devHoldingPct: number | null
  categories: string[]
  description: string | null
}

// /onchain/networks/solana/trending_pools: today's trending Solana pools, one
// entry per base token, in Coingecko's trending order.
export async function trendingTokens(): Promise<{ mint: string; pool: PoolLite }[]> {
  const j = await cg(`/onchain/networks/solana/trending_pools`, { page: 1 })
  const seen = new Set<string>()
  const out: { mint: string; pool: PoolLite }[] = []
  for (const p of j.data ?? []) {
    const pool = parsePool(p)
    if (!pool.baseMint || seen.has(pool.baseMint)) continue
    seen.add(pool.baseMint)
    out.push({ mint: pool.baseMint, pool })
  }
  return out
}

// /onchain/networks/solana/tokens/{address}/info
export async function tokenInfo(mint: string): Promise<TokenInfo> {
  const j = await cg(`/onchain/networks/solana/tokens/${mint}/info`)
  const a = j.data?.attributes ?? {}
  return {
    gtScore: num(a.gt_score),
    mintAuthority: a.mint_authority ?? null,
    freezeAuthority: a.freeze_authority ?? null,
    holdersCount: num(a.holders?.count),
    top10Pct: num(a.holders?.distribution_percentage?.top_10),
    isHoneypot: a.is_honeypot ?? null,
    devHoldingPct: num(a.developer_holding_percentage),
    categories: a.categories ?? [],
    description: a.description ?? null,
  }
}

export type Trade = { kind: 'buy' | 'sell'; usd: number; ts: string; from: string; tx: string }

// /onchain/networks/solana/pools/{pool}/trades
export async function poolTrades(pool: string): Promise<Trade[]> {
  const j = await cg(`/onchain/networks/solana/pools/${pool}/trades`)
  return (j.data ?? []).map((t: any) => ({
    kind: t.attributes.kind,
    usd: num(t.attributes.volume_in_usd) ?? 0,
    ts: t.attributes.block_timestamp,
    from: t.attributes.tx_from_address,
    tx: t.attributes.tx_hash,
  }))
}

export type LiquidityEvent = { kind: 'add' | 'remove'; usd: number; ts: string; from: string; tx: string }

// /onchain/networks/solana/pools/{pool}/liquidity_events (Analyst plan)
export async function liquidityEvents(pool: string): Promise<LiquidityEvent[] | null> {
  try {
    const j = await cg(`/onchain/networks/solana/pools/${pool}/liquidity_events`, { per_page: 50 })
    return (j.data ?? []).map((e: any) => ({
      kind: e.attributes.kind,
      usd: num(e.attributes.volume_in_usd) ?? 0,
      ts: e.attributes.block_timestamp,
      from: e.attributes.tx_from_address,
      tx: e.attributes.tx_hash,
    }))
  } catch (e) {
    if (e instanceof CgError && (e.status === 503 || e.status === 401 || e.status === 403)) return null
    throw e
  }
}

export type Holder = { address: string; pct: number; usd: number | null }

// /onchain/networks/solana/tokens/{address}/top_holders (Analyst plan)
export async function topHolders(mint: string): Promise<Holder[] | null> {
  try {
    const j = await cg(`/onchain/networks/solana/tokens/${mint}/top_holders`, { holders: 20 })
    const list = j.data?.attributes?.holders ?? []
    return list.map((h: any) => ({ address: h.address, pct: num(h.percentage) ?? 0, usd: num(h.value) }))
  } catch (e) {
    if (e instanceof CgError && (e.status === 503 || e.status === 401 || e.status === 403)) return null
    throw e
  }
}

export type WalletHolding = {
  mint: string
  symbol: string
  name: string
  decimals: number
  amount: number
  rawAmount: string
  priceUsd: number | null
  valueUsd: number | null
  reserveUsd: number | null
}

// /onchain/wallets/{address}/balances?networks=solana (Analyst plan)
export async function walletBalances(address: string): Promise<WalletHolding[] | null> {
  try {
    const j = await cg(`/onchain/wallets/${address}/balances`, { networks: 'solana', per_page: 100 })
    const list = j.data?.attributes?.balances ?? []
    return list.map((b: any) => ({
      mint: b.token_type === 'native' ? WSOL_MINT : b.address,
      symbol: b.symbol,
      name: b.name,
      decimals: b.decimals,
      amount: num(b.balance) ?? Number(b.balance_raw) / 10 ** b.decimals,
      rawAmount: String(b.balance_raw),
      priceUsd: num(b.price_usd),
      valueUsd: num(b.value_usd),
      reserveUsd: num(b.total_reserve_in_usd),
    }))
  } catch (e) {
    if (e instanceof CgError && (e.status === 503 || e.status === 401 || e.status === 403 || e.status === 400)) return null
    throw e
  }
}

// /onchain/simple/networks/solana/token_price/{addresses}
export async function tokenPrices(mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  const uniq = [...new Set(mints)]
  for (let i = 0; i < uniq.length; i += 30) {
    const j = await cg(`/onchain/simple/networks/solana/token_price/${uniq.slice(i, i + 30).join(',')}`)
    const prices = j.data?.attributes?.token_prices ?? {}
    for (const [k, v] of Object.entries(prices)) {
      const n = num(v)
      if (n != null) out[k] = n
    }
  }
  return out
}
