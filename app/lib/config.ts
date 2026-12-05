// Public values only. The CoinGecko key lives on the proxy, never in the APK.
export const PROXY_URL = process.env.EXPO_PUBLIC_PROXY_URL ?? 'https://exit-plan-proxy.vercel.app'
export const APP_TOKEN = process.env.EXPO_PUBLIC_APP_TOKEN ?? ''
export const MAINNET_RPC = process.env.EXPO_PUBLIC_MAINNET_RPC ?? 'https://api.mainnet-beta.solana.com'
export const DEVNET_RPC = 'https://api.devnet.solana.com'
export const JUP_API = 'https://lite-api.jup.ag/swap/v1'

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'

export const CG_ATTRIBUTION_URL = 'https://www.coingecko.com/en/api?utm_source=exitplan&utm_medium=referral'

// Default alarm thresholds (editable in Settings).
export const DEFAULT_THRESHOLDS = {
  liquidityDropPct: 30,
  priceDropPct: 20,
  haircutPct: 10,
  removeUsd: 5000,
}

// Wallets anyone can open from the "Try a public wallet" list. These are
// protocol-owned addresses published by their projects, not personal wallets.
// (Pump.fun's fee wallets were tried: they hold 4k-470k token accounts, too many
// to read without the Coingecko wallet API. The demo bag covers judges instead.)
export const SAMPLE_WALLETS: { label: string; address: string }[] = []
