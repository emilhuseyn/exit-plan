import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import Clipboard from '@react-native-clipboard/clipboard'
import { router, Stack } from 'expo-router'
import React, { useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Attribution, Bar, Big, Btn, C, Card, DoorBadge, Loading, Screen, T, TokenIcon } from '@/components/ui'
import { useBag, useWalletView } from '@/components/use-wallet-view'
import { DEMO_BAG, DEMO_POSITION_USD, HoldingRow } from '@/lib/exit'
import { amount as fmtAmount, ago, short, usd } from '@/lib/format'
import { isValidAddress } from '@/lib/rpc'
import { setState, useStore } from '@/lib/store'
import { SAMPLE_WALLETS } from '@/lib/config'

const DEMO_USD = usd(DEMO_POSITION_USD).replace(/\.00$/, '')

export default function BagScreen() {
  const { address, own, isOwn } = useWalletView()
  const [progress, setProgress] = useState('')
  const bag = useBag(address, setProgress)
  const [picking, setPicking] = useState(false)
  const watch = useStore((s) => s.watch)
  const isDemo = address === DEMO_BAG
  const openDemo = () => void setState(() => ({ viewAddress: DEMO_BAG }))

  return (
    <>
      <Stack.Screen options={{ title: 'Your bag, for real' }} />
      <Screen refreshing={bag.isFetching && !!bag.data} onRefresh={() => bag.refetch()}>
        <Pressable onPress={() => setPicking((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: C.card2, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 }}>
          <MaterialIcons name={isOwn ? 'account-circle' : isDemo ? 'science' : 'visibility'} size={16} color={isOwn ? C.green : isDemo ? C.exit : C.blue} />
          <T small bold>
            {isDemo ? 'Demo bag' : address ? short(address, 5) : 'No wallet'}
          </T>
          <T small muted>
            {isOwn ? 'your wallet' : isDemo ? `${DEMO_USD} in each trending token` : 'read-only view'}
          </T>
          <MaterialIcons name={picking ? 'expand-less' : 'expand-more'} size={16} color={C.muted} />
        </Pressable>

        {picking ? <AddressPicker own={own} onDone={() => setPicking(false)} /> : null}

        {bag.isLoading ? <Loading text={progress || 'Loading'} /> : null}
        {bag.error ? (
          <Card>
            <T style={{ color: C.red }}>Could not load this wallet: {String((bag.error as Error).message)}</T>
            <Btn title="Try again" kind="quiet" onPress={() => bag.refetch()} style={{ marginTop: 10 }} />
          </Card>
        ) : null}

        {bag.data ? (
          <>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View>
                  <T small muted>
                    Paper value
                  </T>
                  <Big size={24} color={C.muted}>
                    {usd(bag.data.paperUsd)}
                  </Big>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T small muted>
                    You could actually get
                  </T>
                  <Big size={24} color={C.green}>
                    {usd(bag.data.exitUsd)}
                  </Big>
                </View>
              </View>
              <View style={{ marginVertical: 12 }}>
                <Bar exit={bag.data.exitUsd} paper={bag.data.paperUsd} />
              </View>
              <T>
                Selling everything now would lose <T bold style={{ color: bag.data.haircutUsd > 0.01 ? C.red : C.green }}>{usd(bag.data.haircutUsd)}</T>
                {bag.data.paperUsd > 0 ? ` (${((bag.data.haircutUsd / bag.data.paperUsd) * 100).toFixed(1)}%)` : ''} to thin liquidity.
              </T>
              <T small muted style={{ marginTop: 8 }}>
                Paper = balance x Coingecko onchain price. Actual = USDC a full exit would pay through Jupiter right now. Updated {ago(bag.data.ts)}.
              </T>
            </Card>

            {bag.data.rows.length === 0 ? (
              <Card>
                <T>This wallet holds no priced tokens on Solana mainnet{bag.data.dust ? ` (${bag.data.dust} dust or unpriced)` : ''}.</T>
                <T muted small style={{ marginTop: 6 }}>
                  On the Fake Wallet or a fresh wallet, open the demo bag: a {DEMO_USD} position in each of today's trending Solana tokens from Coingecko, priced and exit-quoted live.
                </T>
                <Btn title="Open the demo bag" icon="science" kind="primary" onPress={openDemo} style={{ marginTop: 12 }} />
              </Card>
            ) : (
              <Card title={`Holdings, worst exit first`} right={<T small muted>{`${bag.data.rows.length} tokens`}</T>} style={{ paddingHorizontal: 0 }}>
                {bag.data.rows.map((r, i) => (
                  <Row key={r.mint} r={r} watched={!!watch[r.mint]} last={i === bag.data!.rows.length - 1} />
                ))}
              </Card>
            )}
            {isDemo ? (
              <T small muted style={{ textAlign: 'center' }}>
                Hypothetical {DEMO_USD} positions in Coingecko's trending Solana pools right now. Exit quotes are real Jupiter quotes for those amounts.
              </T>
            ) : null}
            {bag.data.truncated ? (
              <T small style={{ textAlign: 'center', color: C.amber }}>
                Large wallet: priced the first {bag.data.rows.length + bag.data.dust} token accounts, {bag.data.truncated} more not read. The Coingecko wallet API ranks holdings by value when the proxy has an Analyst key.
              </T>
            ) : null}
            {bag.data.dust ? (
              <T small muted style={{ textAlign: 'center' }}>
                {bag.data.dust} more token(s) under $1 or without a Coingecko price are hidden.
              </T>
            ) : null}
            <Attribution source={bag.data.source} extra={`${bag.data.holdingsSource === 'demo' ? 'Tokens from Coingecko trending pools' : `Holdings via ${bag.data.holdingsSource === 'coingecko-wallet' ? 'Coingecko wallet API' : 'Solana RPC'}`} · exit quotes via Jupiter`} />
          </>
        ) : null}
      </Screen>
    </>
  )
}

function Row({ r, watched, last }: { r: HoldingRow; watched: boolean; last: boolean }) {
  const lost = r.exitUsd != null ? r.paperUsd - r.exitUsd : null
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/(tabs)/bag/[mint]', params: { mint: r.mint, raw: r.rawAmount, amount: String(r.amount), decimals: String(r.decimals), symbol: r.symbol } })}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.line, backgroundColor: pressed ? C.card2 : 'transparent' })}
    >
      <TokenIcon uri={r.image} symbol={r.symbol} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T bold numberOfLines={1} style={{ flexShrink: 1 }}>
            {r.symbol}
          </T>
          {watched ? <MaterialIcons name="notifications-active" size={14} color={C.exit} /> : null}
        </View>
        <T small muted numberOfLines={1}>
          {fmtAmount(r.amount)} · {r.route.length ? r.route.slice(0, 2).join(' + ') : r.quoteStatus === 'stable' ? 'stablecoin' : 'no route'}
        </T>
        <DoorBadge door={r.door} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <T small muted style={{ textDecorationLine: lost && lost > 0.005 ? 'line-through' : 'none' }}>
          {usd(r.paperUsd)}
        </T>
        <T bold style={{ color: r.door === 'closing' ? C.red : r.door === 'narrowing' ? C.amber : C.text }}>
          {r.exitUsd != null ? usd(r.exitUsd) : '-'}
        </T>
        {r.haircutPct != null && r.haircutPct >= 0.1 ? (
          <T small style={{ color: r.haircutPct >= 15 ? C.red : r.haircutPct >= 3 ? C.amber : C.muted }}>
            -{r.haircutPct.toFixed(1)}%
          </T>
        ) : null}
      </View>
    </Pressable>
  )
}

function AddressPicker({ own, onDone }: { own: string | null; onDone: () => void }) {
  const [text, setText] = useState('')
  const ok = isValidAddress(text)
  const go = (a: string | null) => {
    void setState(() => ({ viewAddress: a && a !== own ? a : null }))
    onDone()
  }
  return (
    <Card title="Look at a wallet">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={text}
          onChangeText={(t) => setText(t.trim())}
          placeholder="Paste a Solana address"
          placeholderTextColor={C.dim}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ flex: 1, backgroundColor: C.bg, color: C.text, borderRadius: 10, borderWidth: 1, borderColor: ok || !text ? C.line : C.red, paddingHorizontal: 12, height: 44 }}
        />
        <Pressable onPress={async () => setText((await Clipboard.getString()).trim())} style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name="content-paste" size={20} color={C.text} />
        </Pressable>
        <Pressable onPress={() => router.push('/scan')} style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name="qr-code-scanner" size={20} color={C.text} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Btn title="Open read-only" kind="primary" disabled={!ok} onPress={() => go(text)} style={{ flex: 1 }} />
        {own ? <Btn title="My wallet" kind="ghost" onPress={() => go(null)} style={{ flex: 1 }} /> : null}
      </View>
      <Pressable onPress={() => go(DEMO_BAG)} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <MaterialIcons name="science" size={16} color={C.exit} />
        <T small style={{ color: C.exit, flex: 1 }}>
          Demo bag: {DEMO_USD} in each of today's trending Solana tokens (Coingecko)
        </T>
      </Pressable>
      {SAMPLE_WALLETS.length ? (
        <View style={{ marginTop: 10, gap: 6 }}>
          <T small muted>
            Public wallets to try
          </T>
          {SAMPLE_WALLETS.map((w) => (
            <Pressable key={w.address} onPress={() => go(w.address)}>
              <T small style={{ color: C.blue }}>
                {w.label} · {short(w.address, 4)}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Card>
  )
}
