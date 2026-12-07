import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import React, { useState } from 'react'
import { Alert, Linking, View } from 'react-native'
import { alertWhenActive, Attribution, Big, Btn, C, Card, DoorBadge, KV, Loading, Screen, T, TokenIcon } from '@/components/ui'
import { useSigner, useWalletView } from '@/components/use-wallet-view'
import { buildTokenReport, DEMO_BAG, exitQuote, judgeDoor, safeSellUsd } from '@/lib/exit'
import { amount as fmtAmount, ago, pct, price as fmtPrice, short, usd } from '@/lib/format'
import { quote, swapTransaction } from '@/lib/jup'
import { mainnetConnection } from '@/lib/rpc'
import { setState, useStore, log } from '@/lib/store'
import { ensureNotificationPermission } from '@/lib/guard'
import { explorerTx } from '@/components/cluster/cluster-provider'

export default function TokenScreen() {
  const p = useLocalSearchParams<{ mint: string; raw?: string; amount?: string; decimals?: string; symbol?: string }>()
  const mint = p.mint
  const raw = p.raw ?? '0'
  const amt = Number(p.amount ?? 0)
  const { isOwn, own, address } = useWalletView()
  const network = useStore((s) => s.network)
  const watched = useStore((s) => s.watch[mint])
  const qc = useQueryClient()
  const signer = useSigner()
  const [exiting, setExiting] = useState(false)

  const report = useQuery({ queryKey: ['token', mint], queryFn: () => buildTokenReport(mint), staleTime: 30_000 })
  const m = report.data?.market
  const paperUsd = m?.priceUsd != null ? m.priceUsd * amt : 0
  const ex = useQuery({
    queryKey: ['exit', mint, raw],
    queryFn: () => exitQuote(mint, raw, paperUsd),
    enabled: !!m && raw !== '0',
    staleTime: 20_000,
  })

  const r = report.data
  const sellBuyRatio = r && r.buyUsd > 0 ? r.sellUsd / r.buyUsd : null
  const verdict =
    m && ex.data
      ? judgeDoor(
          { haircutPct: ex.data.haircutPct, quoteStatus: ex.data.quoteStatus, paperUsd, reserveUsd: m.reserveUsd },
          { removedUsd24: r?.removedUsd24, sellBuyRatio, top10Pct: r?.info?.top10Pct, mintAuthority: r?.info?.mintAuthority },
        )
      : null
  const safe = m ? safeSellUsd(m.reserveUsd) : 0
  const quoteGap = ex.data?.exitUsd != null && paperUsd > 0 ? (ex.data.exitUsd / paperUsd - 1) * 100 : null

  async function toggleWatch() {
    if (watched) {
      await setState((s) => {
        const w = { ...s.watch }
        delete w[mint]
        return { watch: w }
      })
      return
    }
    const granted = await ensureNotificationPermission()
    if (!granted) Alert.alert('Notifications are off', 'Exit Plan can still watch, but Android will not show the alarm. Turn notifications on in system settings.')
    await setState((s) => ({
      watch: { ...s.watch, [mint]: { mint, symbol: m?.symbol ?? p.symbol ?? '?', baseline: { price: m?.priceUsd ?? null, reserveUsd: m?.reserveUsd ?? 0, haircutPct: ex.data?.haircutPct ?? null, ts: Date.now() } } },
    }))
    await log(`Watching ${m?.symbol ?? mint.slice(0, 4)} (baseline ${usd(m?.reserveUsd ?? 0, { compact: true })} liquidity)`)
  }

  async function exitNow() {
    if (!own || !m) return
    const go = async () => {
      setExiting(true)
      try {
        const q = await quote({ inputMint: mint, amount: raw, slippageBps: 150 })
        if (!q) throw new Error('No route right now')
        const tx = await swapTransaction(q, own)
        const slot = await mainnetConnection().getSlot('confirmed')
        const sig = await signer.signAndSend(tx, slot)
        await log(`Exited ${m.symbol} now: ${short(sig, 6)}`, 'fire')
        qc.invalidateQueries({ queryKey: ['bag'] })
        void alertWhenActive('Exit sent', `Swapped ${m.symbol} to USDC.`, [{ text: 'View', onPress: () => Linking.openURL(explorerTx(sig, 'mainnet')) }, { text: 'OK' }])
      } catch (e: any) {
        void alertWhenActive('Exit failed', String(e?.message ?? e).slice(0, 300))
      } finally {
        setExiting(false)
      }
    }
    Alert.alert(`Sell all ${m.symbol} now?`, `Jupiter quotes ${usd(ex.data?.exitUsd ?? null)} USDC for ${fmtAmount(amt)} ${m.symbol} (paper ${usd(paperUsd)}). Your wallet will ask you to approve.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sell all', style: 'destructive', onPress: () => void go() },
    ])
  }

  return (
    <>
      <Stack.Screen options={{ title: m?.symbol ?? p.symbol ?? 'Token' }} />
      <Screen refreshing={report.isFetching && !!report.data} onRefresh={() => (report.refetch(), ex.refetch())}>
        {report.isLoading ? <Loading text="Reading Coingecko onchain data" /> : null}
        {m ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <TokenIcon uri={m.image} symbol={m.symbol} size={48} />
              <View style={{ flex: 1 }}>
                <T bold style={{ fontSize: 20 }}>
                  {m.name}
                </T>
                <T muted small>
                  ${fmtPrice(m.priceUsd)} · {pct(m.pools[0]?.change24h ?? null)} 24h · {short(mint, 4)}
                </T>
              </View>
            </View>

            {amt > 0 ? (
              <Card title="Your exit">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <T small muted>
                      Paper
                    </T>
                    <Big size={22} color={C.muted}>
                      {usd(paperUsd)}
                    </Big>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T small muted>
                      Full exit pays
                    </T>
                    <Big size={22} color={ex.data?.quoteStatus === 'no-route' ? C.red : C.green}>
                      {ex.isLoading ? '...' : ex.data?.exitUsd != null ? usd(ex.data.exitUsd) : '-'}
                    </Big>
                  </View>
                </View>
                <View style={{ marginTop: 10 }}>
                  <KV k="Amount" v={`${fmtAmount(amt)} ${m.symbol}`} />
                  <KV k="Quote vs Coingecko price" v={quoteGap != null ? pct(quoteGap) : '-'} color={quoteGap != null && quoteGap < -3 ? C.red : C.text} />
                  <KV k="Route" v={ex.data?.route.length ? ex.data.route.join(' + ') : ex.data?.quoteStatus === 'no-route' ? 'none found' : '-'} />
                </View>
              </Card>
            ) : null}

            {verdict ? (
              <Card title="Exit door" right={<DoorBadge door={verdict.door} big />}>
                {verdict.reasons.map((x) => (
                  <View key={x} style={{ flexDirection: 'row', gap: 8, paddingVertical: 3 }}>
                    <MaterialIcons name="chevron-right" size={18} color={C.muted} />
                    <T style={{ flex: 1 }}>{x}</T>
                  </View>
                ))}
              </Card>
            ) : null}

            <Card title="How much can leave at once">
              <Big size={22}>{usd(safe)}</Big>
              <T muted small>
                Sell size for about 1% price impact, from {usd(m.reserveUsd, { compact: true })} of {m.symbol} sitting in {m.pools.length} pool(s) (Coingecko total reserve, token side).
                {paperUsd > safe && safe > 0 ? ` Your position needs about ${Math.ceil(paperUsd / safe)} slices to leave quietly.` : ''}
              </T>
            </Card>

            <Card title="Liquidity">
              {m.pools.slice(0, 4).map((pl) => (
                <KV key={pl.address} k={`${pl.name} · ${pl.dex}${pl.createdAt ? ` · ${ago(pl.createdAt).replace(' ago', ' old')}` : ''}`} v={usd(pl.reserveUsd, { compact: true })} />
              ))}
              <View style={{ height: 1, backgroundColor: C.line, marginVertical: 6 }} />
              {r?.removes ? (
                <>
                  <KV k="Net liquidity pulled, 24h" v={usd(r.removedUsd24 ?? 0, { compact: true })} color={(r.removedUsd24 ?? 0) > m.reserveUsd * 0.1 ? C.red : C.text} />
                  {r.removes.slice(0, 3).map((e) => (
                    <T key={e.tx} small muted>
                      {`remove ${usd(e.usd, { compact: true })} · ${ago(e.ts)} · by ${short(e.from, 4)}`}
                    </T>
                  ))}
                </>
              ) : (
                <T small muted>
                  Liquidity add/remove events need the Coingecko Analyst plan on the proxy.
                </T>
              )}
            </Card>

            <Card title="Who is selling">
              <KV k="Last trades in top pool: sells" v={usd(r?.sellUsd ?? 0, { compact: true })} color={C.red} />
              <KV k="Buys" v={usd(r?.buyUsd ?? 0, { compact: true })} color={C.green} />
              <KV k="24h volume" v={usd(m.volume24, { compact: true })} />
            </Card>

            <Card title="Holders and contract">
              <KV k="Holders" v={r?.info?.holdersCount != null ? r.info.holdersCount.toLocaleString('en-US') : '-'} />
              <KV k="Top 10 hold" v={r?.info?.top10Pct != null ? `${r.info.top10Pct.toFixed(1)}%` : '-'} color={(r?.info?.top10Pct ?? 0) >= 60 ? C.amber : C.text} />
              <KV k="Mint authority" v={r?.info?.mintAuthority ?? '-'} color={r?.info?.mintAuthority === 'yes' ? C.amber : C.text} />
              <KV k="Freeze authority" v={r?.info?.freezeAuthority ?? '-'} color={r?.info?.freezeAuthority === 'yes' ? C.amber : C.text} />
              <KV k="GeckoTerminal score" v={r?.info?.gtScore != null ? r.info.gtScore.toFixed(0) : '-'} />
              {r?.holders?.slice(0, 3).map((h) => <KV key={h.address} k={`holder ${short(h.address, 4)}`} v={`${h.pct.toFixed(1)}%`} />)}
            </Card>

            <View style={{ gap: 10 }}>
              <Btn title={watched ? 'Watching: alarms on' : 'Watch: alarm me if the door narrows'} icon={watched ? 'notifications-active' : 'notifications-none'} kind={watched ? 'quiet' : 'ghost'} onPress={() => void toggleWatch()} />
              {isOwn && amt > 0 ? (
                <>
                  <Btn
                    title="Arm a pre-signed exit"
                    icon="bolt"
                    onPress={() =>
                      router.push({ pathname: '/(tabs)/bag/arm', params: { mint, raw, amount: String(amt), decimals: p.decimals ?? '0', symbol: m.symbol, price: String(m.priceUsd ?? ''), reserve: String(m.reserveUsd) } })
                    }
                  />
                  {network === 'mainnet' ? <Btn title="Exit now (sell all to USDC)" icon="logout" kind="danger" busy={exiting} onPress={() => void exitNow()} /> : null}
                </>
              ) : amt > 0 && own && network === 'devnet' ? (
                // Rehearsal on someone else's bag: the connected wallet signs the devnet memo exit for this position.
                <Btn
                  title="Rehearse an armed exit (devnet)"
                  icon="bolt"
                  onPress={() =>
                    router.push({ pathname: '/(tabs)/bag/arm', params: { mint, raw, amount: String(amt), decimals: p.decimals ?? '0', symbol: m.symbol, price: String(m.priceUsd ?? ''), reserve: String(m.reserveUsd) } })
                  }
                />
              ) : amt > 0 ? (
                <T small muted style={{ textAlign: 'center' }}>
                  {address === DEMO_BAG ? 'Demo position.' : 'Read-only view. Connect this wallet to arm or run an exit, or'} Switch Settings to Devnet to rehearse an armed exit on this position.
                </T>
              ) : null}
            </View>
            <Attribution source={r?.source} extra="Exit quotes via Jupiter" />
          </>
        ) : report.isError ? (
          <Card>
            <T style={{ color: C.red }}>{String((report.error as Error).message)}</T>
          </Card>
        ) : null}
      </Screen>
    </>
  )
}
