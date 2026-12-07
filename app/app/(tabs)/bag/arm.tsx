import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useQuery } from '@tanstack/react-query'
import { PublicKey } from '@solana/web3.js'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import React, { useMemo, useState } from 'react'
import { TextInput, View } from 'react-native'
import { alertWhenActive, Attribution, Btn, C, Card, Chip, KV, Screen, T } from '@/components/ui'
import { useSigner, useWalletView } from '@/components/use-wallet-view'
import { amount as fmtAmount, price as fmtPrice, usd } from '@/lib/format'
import { armPlan, newPlanId, previewArm } from '@/lib/plans'
import { log, useStore } from '@/lib/store'
import { ensureNotificationPermission, registerGuardTask } from '@/lib/guard'

const SHARES = [25, 50, 100]
const TRIGGER_DROPS = [10, 25, 50]
const FLOORS = [30, 50, 70]

export default function ArmScreen() {
  const p = useLocalSearchParams<{ mint: string; raw: string; amount: string; decimals: string; symbol: string; price: string; reserve: string }>()
  const network = useStore((s) => s.network)
  const { own } = useWalletView()
  const signer = useSigner()
  const priceNow = Number(p.price) || 0
  const reserveNow = Number(p.reserve) || 0
  const [share, setShare] = useState(100)
  const [kind, setKind] = useState<'price' | 'liquidity'>('price')
  const [drop, setDrop] = useState(25)
  const [floorPct, setFloorPct] = useState(50)
  const [custom, setCustom] = useState('')
  const [step, setStep] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const rawAmount = useMemo(() => ((BigInt(p.raw) * BigInt(share)) / 100n).toString(), [p.raw, share])
  const amount = (Number(p.amount) * share) / 100
  const paperUsd = amount * priceNow
  const triggerPrice = custom && kind === 'price' ? Number(custom) : priceNow * (1 - drop / 100)
  const triggerReserve = custom && kind === 'liquidity' ? Number(custom) : reserveNow * (1 - drop / 100)
  // The floor is measured against what the position would be worth at the trigger.
  const valueAtTrigger = kind === 'price' ? amount * triggerPrice : paperUsd * (1 - drop / 100)
  const floorUsd = valueAtTrigger * (floorPct / 100)

  const preview = useQuery({
    queryKey: ['arm-preview', p.mint, rawAmount, floorUsd.toFixed(4)],
    queryFn: () => previewArm(p.mint, rawAmount, floorUsd),
    enabled: network === 'mainnet' && floorUsd > 0,
    retry: false,
    staleTime: 15_000,
  })

  async function arm() {
    if (!own) return
    setBusy(true)
    setError('')
    try {
      await ensureNotificationPermission()
      setStep('Wallet prompt 1 of 2: create this plan’s nonce account')
      const plan = await armPlan(
        {
          network,
          owner: new PublicKey(own),
          planId: newPlanId(),
          mint: p.mint,
          symbol: p.symbol,
          decimals: Number(p.decimals),
          rawAmount,
          amount,
          floorUsd,
          trigger: kind === 'price' ? { kind: 'price', below: triggerPrice } : { kind: 'liquidity', belowUsd: triggerReserve },
          armedPriceUsd: priceNow || null,
          armedReserveUsd: reserveNow,
        },
        network === 'mainnet' ? preview.data ?? null : null,
        {
          ...signer,
          sign: async (tx) => {
            setStep('Wallet prompt 2 of 2: sign the exit now, it is sent later')
            return signer.sign(tx)
          },
        },
      )
      await registerGuardTask().catch(() => {})
      setStep('')
      void alertWhenActive('Exit armed', `Your phone now holds a signed exit for ${fmtAmount(plan.amount)} ${plan.symbol}. It fires when the trigger hits and cannot pay less than ${usd(plan.floorUsd)}.`, [
        { text: 'See plans', onPress: () => router.replace('/(tabs)/plans') },
      ])
    } catch (e: any) {
      setStep('')
      // Shown inline too: an Alert raised while the wallet activity is closing can be dropped.
      const msg = String(e?.message ?? e).slice(0, 300)
      setError(msg)
      console.warn('[arm] not armed:', msg)
      await log(`Not armed: ${msg}`, 'error').catch(() => {})
      void alertWhenActive('Not armed', msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: `Arm ${p.symbol} exit` }} />
      <Screen>
        {network === 'devnet' ? (
          <Card style={{ borderColor: C.blue }}>
            <T>
              <T bold style={{ color: C.blue }}>Devnet rehearsal.</T> Same nonce account and pre-signed transaction, on devnet. Jupiter has no devnet, so the signed transaction carries a memo describing this exit instead of a swap. Prices and triggers are live Coingecko data.
            </T>
          </Card>
        ) : null}

        <Card title="How much">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {SHARES.map((s) => (
              <Chip key={s} label={`${s}%`} active={share === s} onPress={() => setShare(s)} />
            ))}
          </View>
          <T muted small style={{ marginTop: 8 }}>
            {fmtAmount(amount)} {p.symbol} · paper {usd(paperUsd)}
          </T>
        </Card>

        <Card title="Fire when">
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <Chip label="Price falls" active={kind === 'price'} onPress={() => (setKind('price'), setCustom(''))} />
            <Chip label="Liquidity is pulled" active={kind === 'liquidity'} onPress={() => (setKind('liquidity'), setCustom(''))} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {TRIGGER_DROPS.map((d) => (
              <Chip key={d} label={`-${d}%`} active={!custom && drop === d} onPress={() => (setDrop(d), setCustom(''))} />
            ))}
            <TextInput
              value={custom}
              onChangeText={setCustom}
              keyboardType="decimal-pad"
              placeholder={kind === 'price' ? 'price $' : 'reserve $'}
              placeholderTextColor={C.dim}
              style={{ flex: 1, color: C.text, borderWidth: 1, borderColor: custom ? C.exit : C.line, borderRadius: 10, paddingHorizontal: 10, height: 38 }}
            />
          </View>
          <T style={{ marginTop: 10 }}>
            {kind === 'price' ? (
              <>
                Fires when the Coingecko onchain price is at or below <T bold style={{ color: C.exit }}>${fmtPrice(triggerPrice)}</T> (now ${fmtPrice(priceNow)}).
              </>
            ) : (
              <>
                Fires when the {p.symbol} held in its pools (Coingecko total reserve) is at or below <T bold style={{ color: C.exit }}>{usd(triggerReserve, { compact: true })}</T> (now {usd(reserveNow, { compact: true })}). This catches a rug pull before the price chart shows it.
              </>
            )}
          </T>
        </Card>

        <Card title="Never sell for less than">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {FLOORS.map((f) => (
              <Chip key={f} label={`${f}%`} active={floorPct === f} onPress={() => setFloorPct(f)} />
            ))}
          </View>
          <T style={{ marginTop: 10 }}>
            Floor <T bold style={{ color: C.exit }}>{usd(floorUsd)}</T> USDC, {floorPct}% of what this is worth at the trigger. It is written into the signed swap as its minimum output, so the exit fails instead of dumping into an empty pool.
          </T>
          {network === 'mainnet' ? (
            <View style={{ marginTop: 10 }}>
              {preview.isLoading ? <T muted small>Finding a route through constant-product pools...</T> : null}
              {preview.error ? <T small style={{ color: C.red }}>{String((preview.error as Error).message)}</T> : null}
              {preview.data ? (
                <>
                  <KV k="Sells for now" v={usd(preview.data.quotedUsd)} />
                  <KV k="Minimum output in the signed swap" v={usd(floorUsd)} />
                  <KV k="Route" v={preview.data.route.join(' + ')} />
                </>
              ) : null}
            </View>
          ) : null}
        </Card>

        <Card title="What happens">
          {[
            ['account-balance', 'Your wallet creates a small nonce account for this plan (about 0.001 SOL rent on mainnet, returned when you cancel).'],
            ['draw', 'You sign the exit once. Its blockhash is the nonce, so the signature does not expire.'],
            ['phone-android', 'Your phone keeps the signed transaction and checks Coingecko: every 30 s while open, about every 15 min in the background.'],
            ['bolt', 'When the trigger hits, the phone simulates and then sends it. No server and no bot holds your keys.'],
            ['cancel', 'Cancel any time: closing the nonce account voids the signature.'],
          ].map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', gap: 10, paddingVertical: 4 }}>
              <MaterialIcons name={icon as any} size={18} color={C.exit} />
              <T style={{ flex: 1 }} small>
                {text}
              </T>
            </View>
          ))}
        </Card>

        {step ? (
          <Card style={{ borderColor: C.exit }}>
            <T bold style={{ color: C.exit }}>
              {step}
            </T>
          </Card>
        ) : null}
        {error ? (
          <Card style={{ borderColor: C.exit }}>
            <T bold style={{ color: C.exit }}>Not armed: {error}</T>
          </Card>
        ) : null}
        <Btn title={network === 'mainnet' ? 'Arm exit (2 wallet prompts)' : 'Arm devnet rehearsal (2 wallet prompts)'} icon="bolt" busy={busy} disabled={!own || floorUsd <= 0 || (network === 'mainnet' && !preview.data)} onPress={() => void arm()} />
        <Attribution extra="Triggers use Coingecko onchain price and pool reserves" />
      </Screen>
    </>
  )
}
