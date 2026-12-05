// Tiny persisted store (AsyncStorage + useSyncExternalStore).
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'
import { DEFAULT_THRESHOLDS } from './config'

export type Network = 'mainnet' | 'devnet'

export type Baseline = { price: number | null; reserveUsd: number; haircutPct: number | null; ts: number }

export type WatchItem = {
  mint: string
  symbol: string
  baseline: Baseline
  last?: Baseline
  lastAlertTs?: number
}

export type PlanStatus = 'armed' | 'fired' | 'failed' | 'cancelled' | 'stale'

export type Plan = {
  id: string
  network: Network
  owner: string
  mint: string
  symbol: string
  decimals: number
  rawAmount: string
  amount: number
  trigger: { kind: 'price'; below: number } | { kind: 'liquidity'; belowUsd: number }
  floorUsd: number // the signed transaction cannot pay out less than this
  armedPriceUsd: number | null
  armedReserveUsd: number
  nonceAccount: string
  nonceValue: string
  signedTx: string // base64, signed by the owner through Mobile Wallet Adapter
  route: string[]
  createdAt: number
  status: PlanStatus
  lastCheck?: { ts: number; priceUsd: number | null; reserveUsd: number | null; note?: string }
  result?: { ts: number; signature?: string; error?: string }
}

export type GuardLogEntry = { ts: number; text: string; level: 'info' | 'alert' | 'fire' | 'error' }

export type State = {
  viewAddress: string | null
  network: Network
  thresholds: typeof DEFAULT_THRESHOLDS
  watch: Record<string, WatchItem>
  plans: Plan[]
  guardLog: GuardLogEntry[]
  lastGuardRun: number | null
}

const KEY = 'exitplan.state.v1'

let state: State = {
  viewAddress: null,
  network: 'mainnet',
  thresholds: { ...DEFAULT_THRESHOLDS },
  watch: {},
  plans: [],
  guardLog: [],
  lastGuardRun: null,
}
let loaded = false
const listeners = new Set<() => void>()

export async function loadState(): Promise<State> {
  if (loaded) return state
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (raw) state = { ...state, ...JSON.parse(raw) }
  } catch {}
  loaded = true
  listeners.forEach((l) => l())
  return state
}

export function getState() {
  return state
}

export async function setState(fn: (s: State) => Partial<State>) {
  if (!loaded) await loadState()
  state = { ...state, ...fn(state) }
  listeners.forEach((l) => l())
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => sel(state),
  )
}

export async function log(text: string, level: GuardLogEntry['level'] = 'info') {
  await setState((s) => ({ guardLog: [{ ts: Date.now(), text, level }, ...s.guardLog].slice(0, 80) }))
}

export async function updatePlan(id: string, patch: Partial<Plan>) {
  await setState((s) => ({ plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
}
