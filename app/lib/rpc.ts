import { Connection, PublicKey } from '@solana/web3.js'
import { DEVNET_RPC, MAINNET_RPC, WSOL_MINT } from './config'

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const TOKEN_2022_PROGRAM = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

let mainnet: Connection | null = null
let devnet: Connection | null = null
export function mainnetConnection() {
  if (!mainnet) mainnet = new Connection(MAINNET_RPC, 'confirmed')
  return mainnet
}
export function devnetConnection() {
  if (!devnet) devnet = new Connection(DEVNET_RPC, 'confirmed')
  return devnet
}
export function connectionFor(network: 'mainnet' | 'devnet') {
  return network === 'devnet' ? devnetConnection() : mainnetConnection()
}

export type RawHolding = { mint: string; rawAmount: string; decimals: number; amount: number }

async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let err: unknown
  for (let i = 0; i < tries; i++) {
    try {
      return await fn()
    } catch (e) {
      err = e
      await new Promise((r) => setTimeout(r, 600 * (i + 1)))
    }
  }
  throw err
}

// Fallback when the CoinGecko wallet endpoint is not available: read SPL and
// Token-2022 balances straight from Solana.
export async function holdingsFromRpc(owner: string): Promise<RawHolding[]> {
  const c = mainnetConnection()
  const pk = new PublicKey(owner)
  const [sol, classic, t22] = await Promise.all([
    retry(() => c.getBalance(pk)),
    retry(() => c.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_PROGRAM })),
    retry(() => c.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_2022_PROGRAM })).catch(() => ({ value: [] as any[] })),
  ])
  const byMint: Record<string, RawHolding> = {}
  for (const acc of [...classic.value, ...t22.value]) {
    const info = (acc.account.data as any).parsed?.info
    const ta = info?.tokenAmount
    if (!ta || ta.amount === '0') continue
    const prev = byMint[info.mint]
    if (prev) {
      const raw = (BigInt(prev.rawAmount) + BigInt(ta.amount)).toString()
      byMint[info.mint] = { ...prev, rawAmount: raw, amount: Number(raw) / 10 ** prev.decimals }
    } else {
      byMint[info.mint] = { mint: info.mint, rawAmount: ta.amount, decimals: ta.decimals, amount: Number(ta.uiAmountString ?? ta.uiAmount) }
    }
  }
  const out = Object.values(byMint)
  if (sol > 0) out.push({ mint: WSOL_MINT, rawAmount: String(sol), decimals: 9, amount: sol / 1e9 })
  return out
}

export function isValidAddress(s: string): boolean {
  try {
    const pk = new PublicKey(s.trim())
    return pk.toBase58() === s.trim()
  } catch {
    return false
  }
}
