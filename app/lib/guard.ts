// The guard: checks CoinGecko data for every watched token and armed exit,
// raises phone alarms, and broadcasts pre-signed exits whose trigger hit.
// Runs every ~30 s while the app is open, and as an Android background task
// (WorkManager, at least every 15 minutes) when it is not.
import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { liquidityEvents, tokensMulti } from './cg'
import { firePlan } from './plans'
import { getState, loadState, log, setState, updatePlan } from './store'
import { price as fmtPrice, usd } from './format'

export const GUARD_TASK = 'exitplan-guard'
export const ALARM_CHANNEL = 'exit-alarms'

let running = false

export async function setupNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  })
  await Notifications.setNotificationChannelAsync(ALARM_CHANNEL, {
    name: 'Exit alarms',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400, 200, 800],
    lightColor: '#F5B400',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  })
}

export async function ensureNotificationPermission() {
  const cur = await Notifications.getPermissionsAsync()
  if (cur.granted) return true
  const req = await Notifications.requestPermissionsAsync()
  return req.granted
}

async function alarm(title: string, body: string, url: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { url }, priority: Notifications.AndroidNotificationPriority.MAX },
    trigger: { channelId: ALARM_CHANNEL } as any,
  })
}

export async function runGuard(origin: 'foreground' | 'background' | 'manual') {
  if (running) return
  running = true
  try {
    const s = await loadState()
    const armed = s.plans.filter((p) => p.status === 'armed')
    const watched = Object.values(s.watch)
    const mints = [...new Set([...armed.map((p) => p.mint), ...watched.map((w) => w.mint)])]
    if (!mints.length) return
    const markets = await tokensMulti(mints)
    const now = Date.now()
    const t = s.thresholds

    // 1) armed exits
    for (const p of armed) {
      const m = markets[p.mint]
      const priceUsd = m?.priceUsd ?? null
      const reserveUsd = m?.reserveUsd ?? null
      let hit = false
      let why = ''
      if (p.trigger.kind === 'price' && priceUsd != null && priceUsd <= p.trigger.below) {
        hit = true
        why = `price $${fmtPrice(priceUsd)} <= $${fmtPrice(p.trigger.below)}`
      }
      if (p.trigger.kind === 'liquidity' && reserveUsd != null && reserveUsd <= p.trigger.belowUsd) {
        hit = true
        why = `liquidity ${usd(reserveUsd, { compact: true })} <= ${usd(p.trigger.belowUsd, { compact: true })}`
      }
      // A blocked exit is retried on every check; alarm when it first gets blocked, not every 30 s.
      const blockedRecently = !!p.lastCheck?.note && !p.lastCheck.note.startsWith('Trigger hit') && now - p.lastCheck.ts < 2 * 3600_000
      await updatePlan(p.id, { lastCheck: { ts: now, priceUsd, reserveUsd, note: hit ? `Trigger hit: ${why}` : undefined } })
      if (hit) {
        const r = await firePlan(p, why)
        if (r.ok) await alarm(`Exit fired: ${p.symbol}`, `${why}. Sent your pre-signed exit (${p.network}).`, `/plans`)
        else if (!blockedRecently) await alarm(`Exit blocked: ${p.symbol}`, `${why}. ${r.error}`, `/plans`)
      }
    }

    // 2) watched tokens: alarm when the exit door narrows
    for (const w of watched) {
      const m = markets[w.mint]
      if (!m) continue
      const cur = { price: m.priceUsd, reserveUsd: m.reserveUsd, haircutPct: null, ts: now }
      const alerts: string[] = []
      if (w.baseline.reserveUsd > 0) {
        const drop = (1 - m.reserveUsd / w.baseline.reserveUsd) * 100
        if (drop >= t.liquidityDropPct) alerts.push(`liquidity down ${drop.toFixed(0)}% (${usd(m.reserveUsd, { compact: true })} left)`)
      }
      if (w.baseline.price && m.priceUsd != null) {
        const drop = (1 - m.priceUsd / w.baseline.price) * 100
        if (drop >= t.priceDropPct) alerts.push(`price down ${drop.toFixed(0)}%`)
      }
      if (m.pools[0] && origin !== 'background') {
        const ev = await liquidityEvents(m.pools[0].address).catch(() => null)
        const since = w.last?.ts ?? w.baseline.ts
        const pulled = (ev ?? []).filter((e) => e.kind === 'remove' && Date.parse(e.ts) > since).reduce((a, e) => a + e.usd, 0)
        if (pulled >= t.removeUsd) alerts.push(`${usd(pulled, { compact: true })} of liquidity pulled from ${m.pools[0].name}`)
      }
      const quiet = w.lastAlertTs && now - w.lastAlertTs < 2 * 3600_000
      if (alerts.length && !quiet) {
        await alarm(`Exit door narrowing: ${m.symbol}`, alerts.join(', '), `/bag/${w.mint}`)
        await log(`${m.symbol}: ${alerts.join(', ')}`, 'alert')
      }
      await setState((st) => ({
        watch: { ...st.watch, [w.mint]: { ...st.watch[w.mint], last: cur, lastAlertTs: alerts.length && !quiet ? now : st.watch[w.mint]?.lastAlertTs } },
      }))
    }
    await setState(() => ({ lastGuardRun: now }))
    if (origin === 'manual') await log(`Checked ${mints.length} token(s), ${armed.length} armed exit(s)`, 'info')
  } catch (e: any) {
    await log(`Guard error: ${String(e?.message ?? e).slice(0, 120)}`, 'error')
  } finally {
    running = false
  }
}

TaskManager.defineTask(GUARD_TASK, async () => {
  try {
    await runGuard('background')
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function registerGuardTask() {
  const status = await BackgroundTask.getStatusAsync()
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false
  const already = await TaskManager.isTaskRegisteredAsync(GUARD_TASK)
  if (!already) await BackgroundTask.registerTaskAsync(GUARD_TASK, { minimumInterval: 15 })
  return true
}

export function guardHasWork() {
  const s = getState()
  return s.plans.some((p) => p.status === 'armed') || Object.keys(s.watch).length > 0
}
