// Exit Plan - CoinGecko proxy.
// The Android app never holds a CoinGecko key. It calls this function, which
// adds the key from the server environment and forwards to the CoinGecko API.
//
// GET /api/cg?p=/onchain/networks/solana/tokens/multi/<mints>&include=top_pools
//
// Env:
//   COINGECKO_API_KEY   key (hackathon Analyst key, or a Demo key)
//   COINGECKO_KEY_KIND  "pro" (default) or "demo"
//   APP_TOKEN           optional shared value the app sends as x-app-token
// Without a key, /onchain/* falls back to the keyless GeckoTerminal API
// (same CoinGecko onchain data, lower rate limit) and /simple/* to the keyless
// CoinGecko API, so development works before the key arrives.

const ALLOWED = [
  /^\/onchain\/networks\/solana\/tokens\/multi\/[1-9A-HJ-NP-Za-km-z,]{32,2000}$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/(info|pools|top_holders|holders_chart|trades|top_traders)$/,
  /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/(minute|hour|day)$/,
  /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/(trades|liquidity_events)$/,
  /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/(minute|hour|day)$/,
  /^\/onchain\/simple\/networks\/solana\/token_price\/[1-9A-HJ-NP-Za-km-z,]{32,2000}$/,
  /^\/onchain\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}\/balances$/,
  /^\/onchain\/networks\/solana\/trending_pools$/,
  /^\/simple\/price$/,
  /^\/search$/,
]

// Analyst-only endpoints have no keyless fallback.
const PRO_ONLY = [/\/top_holders$/, /\/holders_chart$/, /\/liquidity_events$/, /\/top_traders$/, /^\/onchain\/wallets\//, /\/tokens\/[^/]+\/trades$/]

const TTL = [
  [/\/wallets\//, 30],
  [/\/liquidity_events$|\/trades$/, 30],
  [/\/top_holders$|\/holders_chart$|\/info$/, 600],
  [/\/ohlcv\//, 120],
  [/\/trending_pools$/, 300],
]

function ttlFor(path) {
  for (const [re, s] of TTL) if (re.test(path)) return s
  return 30
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })

  const appToken = process.env.APP_TOKEN
  if (appToken && req.headers['x-app-token'] !== appToken) return res.status(401).json({ error: 'bad app token' })

  const url = new URL(req.url, 'http://x')
  const p = url.searchParams.get('p') || ''
  if (!ALLOWED.some((re) => re.test(p))) return res.status(400).json({ error: 'path not allowed', p })
  url.searchParams.delete('p')
  const qs = url.searchParams.toString()

  const key = process.env.COINGECKO_API_KEY
  const kind = (process.env.COINGECKO_KEY_KIND || 'pro').toLowerCase()
  let target
  let headers = { accept: 'application/json' }
  let source
  if (key) {
    const base = kind === 'demo' ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3'
    headers[kind === 'demo' ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key'] = key
    target = base + p + (qs ? '?' + qs : '')
    source = kind === 'demo' ? 'coingecko-demo' : 'coingecko-pro'
  } else if (PRO_ONLY.some((re) => re.test(p))) {
    return res.status(503).json({ error: 'needs the CoinGecko Analyst key on the proxy', p })
  } else if (p.startsWith('/onchain/')) {
    target = 'https://api.geckoterminal.com/api/v2' + p.slice('/onchain'.length) + (qs ? '?' + qs : '')
    source = 'geckoterminal-public'
  } else {
    target = 'https://api.coingecko.com/api/v3' + p + (qs ? '?' + qs : '')
    source = 'coingecko-public'
  }

  try {
    const r = await fetch(target, { headers })
    const body = await r.text()
    res.setHeader('content-type', 'application/json')
    res.setHeader('x-data-source', source)
    if (r.ok) res.setHeader('Cache-Control', `public, s-maxage=${ttlFor(p)}, stale-while-revalidate=60`)
    return res.status(r.status).send(body)
  } catch (e) {
    return res.status(502).json({ error: 'upstream failed', detail: String(e).slice(0, 200) })
  }
}
