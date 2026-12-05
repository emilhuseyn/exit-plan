// Jupiter routing: what a full exit would actually pay, and the swap itself.
import { PublicKey, TransactionInstruction, VersionedTransaction } from '@solana/web3.js'
import { Buffer } from 'buffer'
import { JUP_API, USDC_MINT } from './config'

export type JupQuote = {
  inputMint: string
  inAmount: string
  outputMint: string
  outAmount: string
  otherAmountThreshold: string
  slippageBps: number
  priceImpactPct: string
  routePlan: { swapInfo: { label: string; ammKey: string }; percent: number }[]
  [k: string]: any
}

export async function quote(opts: {
  inputMint: string
  amount: string
  outputMint?: string
  slippageBps?: number
  onlyDirectRoutes?: boolean
  dexes?: string[]
}): Promise<JupQuote | null> {
  const qs = new URLSearchParams({
    inputMint: opts.inputMint,
    outputMint: opts.outputMint ?? USDC_MINT,
    amount: opts.amount,
    slippageBps: String(opts.slippageBps ?? 100),
    restrictIntermediateTokens: 'true',
  })
  if (opts.onlyDirectRoutes) qs.set('onlyDirectRoutes', 'true')
  if (opts.dexes?.length) qs.set('dexes', opts.dexes.join(','))
  const r = await fetch(`${JUP_API}/quote?${qs.toString()}`)
  if (r.status === 400 || r.status === 404) return null
  if (!r.ok) throw new Error(`Jupiter quote ${r.status}`)
  const j = await r.json()
  if (j.error || !j.outAmount) return null
  return j as JupQuote
}

// Ready-to-sign swap (recent blockhash) for an immediate exit.
export async function swapTransaction(q: JupQuote, user: string): Promise<VersionedTransaction> {
  const r = await fetch(`${JUP_API}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: q,
      userPublicKey: user,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200000, priorityLevel: 'high' } },
    }),
  })
  if (!r.ok) throw new Error(`Jupiter swap ${r.status}: ${(await r.text()).slice(0, 160)}`)
  const j = await r.json()
  return VersionedTransaction.deserialize(new Uint8Array(Buffer.from(j.swapTransaction, 'base64')))
}

type RawIx = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string }

function toIx(ix: RawIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data, 'base64'),
  })
}

// Raw instructions, so we can put them behind a durable-nonce advance.
export async function swapInstructions(q: JupQuote, user: string) {
  const r = await fetch(`${JUP_API}/swap-instructions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: q, userPublicKey: user, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: false }),
  })
  if (!r.ok) throw new Error(`Jupiter swap-instructions ${r.status}: ${(await r.text()).slice(0, 160)}`)
  const j = await r.json()
  if (j.error) throw new Error(`Jupiter: ${j.error}`)
  return {
    setup: (j.setupInstructions ?? []).map(toIx) as TransactionInstruction[],
    swap: toIx(j.swapInstruction),
    cleanup: j.cleanupInstruction ? [toIx(j.cleanupInstruction)] : [],
    other: (j.otherInstructions ?? []).map(toIx) as TransactionInstruction[],
    lookupTables: (j.addressLookupTableAddresses ?? []) as string[],
  }
}

// Constant-product AMMs keep a fixed account set, so a pre-signed swap through
// them stays valid while the price moves. Concentrated-liquidity pools need
// tick arrays that change with price, so armed exits avoid them.
export const STABLE_ACCOUNT_DEXES = ['Raydium', 'Raydium CP', 'Pump.fun Amm', 'Meteora DAMM v2', 'Meteora']
