// Armed exits: a swap the owner signs once, in advance, with a durable nonce
// instead of a recent blockhash. The signed transaction never expires, so the
// phone can broadcast it later, the moment the CoinGecko trigger hits, without
// asking the wallet again. The swap carries a minimum output (the floor), so it
// can never sell for less than the owner agreed to when signing.
import {
  ComputeBudgetProgram,
  Connection,
  NONCE_ACCOUNT_LENGTH,
  NonceAccount,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  AddressLookupTableAccount,
} from '@solana/web3.js'
import { Buffer } from 'buffer'
import { MEMO_PROGRAM } from './config'
import { quote, swapInstructions, STABLE_ACCOUNT_DEXES, JupQuote } from './jup'
import { connectionFor } from './rpc'
import { Network, Plan, setState, updatePlan, log } from './store'

export type Signer = {
  signAndSend: (tx: VersionedTransaction, minContextSlot: number) => Promise<string>
  sign: (tx: VersionedTransaction) => Promise<VersionedTransaction>
}

export function newPlanId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

export function nonceSeed(planId: string) {
  return `exitplan:${planId}`.slice(0, 32)
}

export async function nonceAddress(owner: PublicKey, planId: string) {
  return PublicKey.createWithSeed(owner, nonceSeed(planId), SystemProgram.programId)
}

async function readNonce(c: Connection, addr: PublicKey): Promise<{ nonce: string; lamports: number } | null> {
  const info = await c.getAccountInfo(addr, 'confirmed')
  if (!info || info.data.length !== NONCE_ACCOUNT_LENGTH) return null
  return { nonce: NonceAccount.fromAccountData(info.data).nonce, lamports: info.lamports }
}

async function confirm(c: Connection, signature: string, timeoutMs = 45000) {
  const start = Date.now()
  let netErr: unknown = null
  while (Date.now() - start < timeoutMs) {
    let s: Awaited<ReturnType<Connection['getSignatureStatuses']>>['value'][number] = null
    try {
      s = (await c.getSignatureStatuses([signature])).value[0]
    } catch (e) {
      // Right after the wallet hands control back, Android can give the app no
      // network for a moment (DNS fails). Keep polling instead of giving up.
      netErr = e
    }
    if (s?.err) throw new Error(`Transaction failed: ${JSON.stringify(s.err)}`)
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error(`Not confirmed in time (it may still land)${netErr ? `: ${String((netErr as any)?.message ?? netErr).slice(0, 120)}` : ''}`)
}

// Step 1 (wallet prompt 1): create the plan's own nonce account, derived from
// the owner's address and the plan id, so no extra keypair is ever created.
export async function createNonceAccount(network: Network, owner: PublicKey, planId: string, signer: Signer) {
  const c = connectionFor(network)
  const addr = await nonceAddress(owner, planId)
  const existing = await readNonce(c, addr)
  if (existing) return { address: addr, nonce: existing.nonce }
  const lamports = await c.getMinimumBalanceForRentExemption(NONCE_ACCOUNT_LENGTH)
  const balance = await c.getBalance(owner)
  if (balance < lamports + 20_000) {
    const need = ((lamports + 20_000) / 1e9).toFixed(4)
    throw new Error(
      `This wallet has ${(balance / 1e9).toFixed(4)} SOL on ${network}. Arming needs about ${need} SOL: rent for the plan's nonce account (returned when you cancel) plus fees.` +
        (network === 'devnet' ? ' Get devnet SOL in Settings.' : ''),
    )
  }
  const ixs = [
    SystemProgram.createAccountWithSeed({
      fromPubkey: owner,
      newAccountPubkey: addr,
      basePubkey: owner,
      seed: nonceSeed(planId),
      lamports,
      space: NONCE_ACCOUNT_LENGTH,
      programId: SystemProgram.programId,
    }),
    SystemProgram.nonceInitialize({ noncePubkey: addr, authorizedPubkey: owner }),
  ]
  const {
    context: { slot },
    value: bh,
  } = await c.getLatestBlockhashAndContext()
  const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: bh.blockhash, instructions: ixs }).compileToV0Message()
  const sig = await signer.signAndSend(new VersionedTransaction(msg), slot)
  await confirm(c, sig)
  for (let i = 0; i < 10; i++) {
    const n = await readNonce(c, addr).catch(() => null)
    if (n) return { address: addr, nonce: n.nonce }
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('Nonce account not visible yet, try again')
}

export type ArmInput = {
  network: Network
  owner: PublicKey
  planId: string
  mint: string
  symbol: string
  decimals: number
  rawAmount: string
  amount: number
  floorUsd: number
  trigger: Plan['trigger']
  armedPriceUsd: number | null
  armedReserveUsd: number
}

export type ArmPreview = { quote: JupQuote; quotedUsd: number; slippageBps: number; route: string[] }

// Mainnet: find a route through constant-product pools and turn the owner's
// floor into the swap's minimum output.
export async function previewArm(mint: string, rawAmount: string, floorUsd: number): Promise<ArmPreview> {
  const probe = await quote({ inputMint: mint, amount: rawAmount, slippageBps: 50, dexes: STABLE_ACCOUNT_DEXES })
  if (!probe) throw new Error('No route through constant-product pools (Raydium, Raydium CP, PumpSwap, Meteora). Armed exits need one.')
  const quotedUsd = Number(probe.outAmount) / 1e6
  if (floorUsd >= quotedUsd) throw new Error(`Floor $${floorUsd.toFixed(2)} is above what this sells for now ($${quotedUsd.toFixed(2)})`)
  const slippageBps = Math.min(9900, Math.max(50, Math.ceil((1 - floorUsd / quotedUsd) * 10000)))
  const q = await quote({ inputMint: mint, amount: rawAmount, slippageBps, dexes: STABLE_ACCOUNT_DEXES })
  if (!q) throw new Error('Route disappeared, try again')
  return { quote: q, quotedUsd, slippageBps, route: [...new Set(q.routePlan.map((r) => r.swapInfo.label))] }
}

async function lookupTables(c: Connection, addrs: string[]) {
  const out: AddressLookupTableAccount[] = []
  for (const a of addrs) {
    const r = await c.getAddressLookupTable(new PublicKey(a))
    if (r.value) out.push(r.value)
  }
  return out
}

// Step 2 (wallet prompt 2): sign the exit now, broadcast it later.
export async function armPlan(input: ArmInput, preview: ArmPreview | null, signer: Signer): Promise<Plan> {
  const c = connectionFor(input.network)
  const { address: nonceAddr, nonce } = await createNonceAccount(input.network, input.owner, input.planId, signer)
  const advance = SystemProgram.nonceAdvance({ noncePubkey: nonceAddr, authorizedPubkey: input.owner })

  let ixs: TransactionInstruction[]
  let alts: AddressLookupTableAccount[] = []
  let route: string[] = []
  if (input.network === 'mainnet') {
    if (!preview) throw new Error('Missing route preview')
    const parts = await swapInstructions(preview.quote, input.owner.toBase58())
    alts = await lookupTables(c, parts.lookupTables)
    ixs = [
      advance,
      ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
      ...parts.setup,
      parts.swap,
      ...parts.cleanup,
    ]
    route = preview.route
  } else {
    // Devnet rehearsal: Jupiter has no devnet, so the armed transaction carries
    // a memo with the exit it stands for. Same nonce mechanics, no swap.
    const text = `Exit Plan rehearsal: sell ${input.amount} ${input.symbol} if ${input.trigger.kind === 'price' ? `price < $${input.trigger.below}` : `liquidity < $${Math.round(input.trigger.belowUsd)}`}, floor $${input.floorUsd.toFixed(2)}`
    ixs = [advance, new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: input.owner, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') })]
    route = ['devnet memo']
  }
  const msg = new TransactionMessage({ payerKey: input.owner, recentBlockhash: nonce, instructions: ixs }).compileToV0Message(alts)
  const signed = await signer.sign(new VersionedTransaction(msg))
  const plan: Plan = {
    id: input.planId,
    network: input.network,
    owner: input.owner.toBase58(),
    mint: input.mint,
    symbol: input.symbol,
    decimals: input.decimals,
    rawAmount: input.rawAmount,
    amount: input.amount,
    trigger: input.trigger,
    floorUsd: input.floorUsd,
    armedPriceUsd: input.armedPriceUsd,
    armedReserveUsd: input.armedReserveUsd,
    nonceAccount: nonceAddr.toBase58(),
    nonceValue: nonce,
    signedTx: Buffer.from(signed.serialize()).toString('base64'),
    route,
    createdAt: Date.now(),
    status: 'armed',
  }
  await setState((s) => ({ plans: [plan, ...s.plans] }))
  await log(`Armed ${plan.symbol} exit (${plan.network}), nonce ${plan.nonceAccount.slice(0, 6)}`, 'info')
  return plan
}

// Broadcast a pre-signed exit. No wallet involved: the signature already exists.
export async function firePlan(plan: Plan, reason: string): Promise<{ ok: boolean; signature?: string; error?: string }> {
  const c = connectionFor(plan.network)
  const n = await readNonce(c, new PublicKey(plan.nonceAccount))
  if (!n || n.nonce !== plan.nonceValue) {
    await updatePlan(plan.id, { status: 'stale', result: { ts: Date.now(), error: 'Nonce changed or closed; the signed exit is void' } })
    await log(`${plan.symbol} plan is void (nonce changed)`, 'error')
    return { ok: false, error: 'stale nonce' }
  }
  const tx = VersionedTransaction.deserialize(new Uint8Array(Buffer.from(plan.signedTx, 'base64')))
  const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: false, commitment: 'processed' })
  if (sim.value.err) {
    const logs = (sim.value.logs ?? []).join(' ')
    const floorHit = /slippage|0x1771|exceeds desired slippage|SlippageToleranceExceeded/i.test(logs)
    const error = floorHit ? 'Exit would pay less than your floor, so it did not send' : `Simulation failed: ${JSON.stringify(sim.value.err)}`
    await updatePlan(plan.id, { lastCheck: { ts: Date.now(), priceUsd: null, reserveUsd: null, note: error } })
    await log(`${plan.symbol}: ${error}`, 'error')
    return { ok: false, error }
  }
  try {
    const signature = await c.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 5 })
    await confirm(c, signature, 60000)
    await updatePlan(plan.id, { status: 'fired', result: { ts: Date.now(), signature } })
    await log(`FIRED ${plan.symbol} exit: ${reason}`, 'fire')
    return { ok: true, signature }
  } catch (e: any) {
    const error = String(e?.message ?? e).slice(0, 200)
    await updatePlan(plan.id, { status: 'failed', result: { ts: Date.now(), error } })
    await log(`${plan.symbol} exit failed: ${error}`, 'error')
    return { ok: false, error }
  }
}

// Cancel = withdraw everything from the nonce account. That closes it, which
// voids the pre-signed exit and returns the rent.
export async function cancelPlan(plan: Plan, signer: Signer) {
  const c = connectionFor(plan.network)
  const owner = new PublicKey(plan.owner)
  const addr = new PublicKey(plan.nonceAccount)
  const n = await readNonce(c, addr)
  if (n) {
    const {
      context: { slot },
      value: bh,
    } = await c.getLatestBlockhashAndContext()
    const ix = SystemProgram.nonceWithdraw({ noncePubkey: addr, authorizedPubkey: owner, toPubkey: owner, lamports: n.lamports })
    const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: bh.blockhash, instructions: [ix] }).compileToV0Message()
    const sig = await signer.signAndSend(new VersionedTransaction(msg), slot)
    await confirm(c, sig)
  }
  await updatePlan(plan.id, { status: 'cancelled', result: { ts: Date.now() } })
  await log(`Cancelled ${plan.symbol} plan, nonce closed`, 'info')
}
