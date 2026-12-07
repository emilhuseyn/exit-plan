import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Stack } from 'expo-router'
import React, { useState } from 'react'
import { Alert, Linking, Pressable, View } from 'react-native'
import { alertWhenActive, Attribution, Btn, C, Card, KV, Screen, T } from '@/components/ui'
import { explorerAccount, explorerTx } from '@/components/cluster/cluster-provider'
import { useSigner, useWalletView } from '@/components/use-wallet-view'
import { ago, amount as fmtAmount, price as fmtPrice, short, usd } from '@/lib/format'
import { runGuard } from '@/lib/guard'
import { cancelPlan, firePlan } from '@/lib/plans'
import { Plan, setState, useStore } from '@/lib/store'

const STATUS: Record<Plan['status'], { label: string; color: string }> = {
  armed: { label: 'ARMED', color: C.exit },
  fired: { label: 'FIRED', color: C.green },
  failed: { label: 'FAILED', color: C.red },
  cancelled: { label: 'CANCELLED', color: C.muted },
  stale: { label: 'VOID', color: C.muted },
}

export default function PlansScreen() {
  const plans = useStore((s) => s.plans)
  const log = useStore((s) => s.guardLog)
  const lastRun = useStore((s) => s.lastGuardRun)
  const watchCount = useStore((s) => Object.keys(s.watch).length)
  const [checking, setChecking] = useState(false)
  const armed = plans.filter((p) => p.status === 'armed')

  return (
    <>
      <Stack.Screen options={{ title: 'Exit plans' }} />
      <Screen
        refreshing={checking}
        onRefresh={async () => {
          setChecking(true)
          await runGuard('manual')
          setChecking(false)
        }}
      >
        <Card title="Guard">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MaterialIcons name="shield" size={28} color={armed.length || watchCount ? C.green : C.dim} />
            <View style={{ flex: 1 }}>
              <T bold>{armed.length ? `${armed.length} armed exit(s), ${watchCount} watched token(s)` : watchCount ? `${watchCount} watched token(s)` : 'Nothing to guard yet'}</T>
              <T small muted>
                Checks Coingecko every 30 s while open, about every 15 min in the background. Last check {lastRun ? ago(lastRun) : 'never'}.
              </T>
            </View>
          </View>
          <Btn
            title="Check now"
            kind="quiet"
            icon="refresh"
            busy={checking}
            style={{ marginTop: 10 }}
            onPress={async () => {
              setChecking(true)
              await runGuard('manual')
              setChecking(false)
            }}
          />
        </Card>

        {plans.length === 0 ? (
          <Card>
            <T>No exit plans yet.</T>
            <T muted small style={{ marginTop: 6 }}>
              Open a token in your bag and tap "Arm a pre-signed exit". You sign once; the phone sends it when the trigger hits.
            </T>
          </Card>
        ) : (
          plans.map((p) => <PlanCard key={p.id} plan={p} />)
        )}

        {log.length ? (
          <Card
            title="Guard log"
            right={
              <Pressable onPress={() => void setState(() => ({ guardLog: [] }))}>
                <T small muted>
                  clear
                </T>
              </Pressable>
            }
          >
            {log.slice(0, 12).map((l, i) => (
              <T key={i} small style={{ color: l.level === 'fire' ? C.green : l.level === 'alert' ? C.amber : l.level === 'error' ? C.red : C.muted, paddingVertical: 2 }}>
                {ago(l.ts)} · {l.text}
              </T>
            ))}
          </Card>
        ) : null}
        <Attribution extra="Triggers are checked against Coingecko onchain data" />
      </Screen>
    </>
  )
}

function PlanCard({ plan }: { plan: Plan }) {
  const { own } = useWalletView()
  const signer = useSigner()
  const [busy, setBusy] = useState<'' | 'fire' | 'cancel'>('')
  const st = STATUS[plan.status]
  const trig = plan.trigger.kind === 'price' ? `price <= $${fmtPrice(plan.trigger.below)}` : `liquidity <= ${usd(plan.trigger.belowUsd, { compact: true })}`

  return (
    <Card
      title={`${fmtAmount(plan.amount)} ${plan.symbol} · ${plan.network}`}
      right={
        <View style={{ backgroundColor: C.card2, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
          <T small bold style={{ color: st.color }}>
            {st.label}
          </T>
        </View>
      }
    >
      <KV k="Fires when" v={trig} color={C.exit} />
      <KV k="Never sells for less than" v={usd(plan.floorUsd)} />
      <KV k="Route" v={plan.route.join(' + ')} />
      {plan.lastCheck ? (
        <KV
          k={`Last check ${ago(plan.lastCheck.ts)}`}
          v={plan.trigger.kind === 'price' ? (plan.lastCheck.priceUsd != null ? `$${fmtPrice(plan.lastCheck.priceUsd)}` : '-') : usd(plan.lastCheck.reserveUsd, { compact: true })}
        />
      ) : null}
      {plan.lastCheck?.note ? (
        <T small style={{ color: C.amber }}>
          {plan.lastCheck.note}
        </T>
      ) : null}
      <Pressable onPress={() => Linking.openURL(explorerAccount(plan.nonceAccount, plan.network))}>
        <T small style={{ color: C.blue, marginTop: 4 }}>
          nonce account {short(plan.nonceAccount, 5)}
        </T>
      </Pressable>
      {plan.result?.signature ? (
        <Pressable onPress={() => Linking.openURL(explorerTx(plan.result!.signature!, plan.network))}>
          <T small style={{ color: C.green, marginTop: 4 }}>
            sent {short(plan.result.signature, 6)} · {ago(plan.result.ts)}
          </T>
        </Pressable>
      ) : null}
      {plan.result?.error ? (
        <T small style={{ color: C.red, marginTop: 4 }}>
          {plan.result.error}
        </T>
      ) : null}
      {plan.status === 'armed' ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Btn
            title="Fire now"
            kind="quiet"
            icon="bolt"
            busy={busy === 'fire'}
            style={{ flex: 1 }}
            onPress={() =>
              Alert.alert('Send the signed exit now?', plan.network === 'mainnet' ? `This sells ${fmtAmount(plan.amount)} ${plan.symbol} now, with no wallet prompt.` : 'Sends the devnet rehearsal transaction, with no wallet prompt.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Send',
                  onPress: async () => {
                    setBusy('fire')
                    const r = await firePlan(plan, 'fired by hand')
                    setBusy('')
                    if (!r.ok) Alert.alert('Not sent', r.error ?? 'unknown error')
                  },
                },
              ])
            }
          />
          <Btn
            title="Cancel"
            kind="danger"
            icon="close"
            busy={busy === 'cancel'}
            disabled={!own || own !== plan.owner}
            style={{ flex: 1 }}
            onPress={async () => {
              setBusy('cancel')
              try {
                await cancelPlan(plan, signer)
              } catch (e: any) {
                void alertWhenActive('Could not cancel', String(e?.message ?? e).slice(0, 200))
              }
              setBusy('')
            }}
          />
        </View>
      ) : (
        <Pressable onPress={() => void setState((s) => ({ plans: s.plans.filter((x) => x.id !== plan.id) }))}>
          <T small muted style={{ marginTop: 8 }}>
            remove from list
          </T>
        </Pressable>
      )}
    </Card>
  )
}
