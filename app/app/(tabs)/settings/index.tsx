import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useMutation } from '@tanstack/react-query'
import React from 'react'
import { Alert, Linking, Pressable, View } from 'react-native'
import { Attribution, Btn, C, Card, Chip, KV, Screen, T } from '@/components/ui'
import { DEFAULT_THRESHOLDS, PROXY_URL } from '@/lib/config'
import { short, usd } from '@/lib/format'
import { devnetConnection } from '@/lib/rpc'
import { setState, useStore } from '@/lib/store'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'

export default function SettingsScreen() {
  const { account, disconnect } = useMobileWallet()
  const network = useStore((s) => s.network)
  const t = useStore((s) => s.thresholds)

  const airdrop = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error('No wallet')
      const c = devnetConnection()
      const sig = await c.requestAirdrop(account.address, LAMPORTS_PER_SOL)
      await c.confirmTransaction(sig, 'confirmed')
      return (await c.getBalance(account.address)) / LAMPORTS_PER_SOL
    },
    onSuccess: (bal) => Alert.alert('Devnet SOL received', `Balance: ${bal} SOL`),
    onError: (e: any) => Alert.alert('Airdrop failed', `${String(e?.message ?? e).slice(0, 160)}\n\nThe devnet faucet is rate limited. faucet.solana.com also works.`),
  })

  const setT = (k: keyof typeof DEFAULT_THRESHOLDS, v: number) => void setState((s) => ({ thresholds: { ...s.thresholds, [k]: v } }))

  return (
    <Screen>
      <Card title="Wallet">
        <KV k="Connected" v={account ? short(account.address.toBase58(), 6) : 'none'} />
        <Btn title="Disconnect" kind="ghost" icon="link-off" onPress={() => void disconnect()} style={{ marginTop: 8 }} />
      </Card>

      <Card title="Network for signing">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Mainnet: real exits" active={network === 'mainnet'} onPress={() => void setState(() => ({ network: 'mainnet' }))} />
          <Chip label="Devnet: rehearsal" active={network === 'devnet'} onPress={() => void setState(() => ({ network: 'devnet' }))} />
        </View>
        <T small muted style={{ marginTop: 8 }}>
          Bags and prices are always read from mainnet through Coingecko. The network only decides where armed exits are created and sent. Devnet arms the same nonce-based exit with a memo instead of a swap, so you can test the whole flow with the Fake Wallet.
        </T>
        {network === 'devnet' ? <Btn title="Get 1 devnet SOL" kind="quiet" icon="water-drop" busy={airdrop.isPending} onPress={() => airdrop.mutate()} style={{ marginTop: 10 }} /> : null}
      </Card>

      <Card title="Alarm thresholds">
        <Thr label="Liquidity falls by" value={t.liquidityDropPct} options={[20, 30, 50]} suffix="%" onPick={(v) => setT('liquidityDropPct', v)} />
        <Thr label="Price falls by" value={t.priceDropPct} options={[10, 20, 40]} suffix="%" onPick={(v) => setT('priceDropPct', v)} />
        <Thr label="Liquidity pulled since last check" value={t.removeUsd} options={[1000, 5000, 25000]} fmt={(v) => usd(v, { compact: true })} onPick={(v) => setT('removeUsd', v)} />
        <T small muted>
          Measured against the moment you started watching the token.
        </T>
      </Card>

      <Card title="About">
        <T small muted>
          Exit Plan prices your wallet twice: paper value from Coingecko onchain prices, and the USDC a full exit would pay through Jupiter. Armed exits are durable-nonce transactions you sign once; your phone holds them and sends them when Coingecko data crosses your trigger.
        </T>
        <Pressable onPress={() => Linking.openURL(`${PROXY_URL}/`)}>
          <T small style={{ color: C.blue, marginTop: 8 }}>
            Coingecko proxy: {PROXY_URL.replace('https://', '')}
          </T>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
          <MaterialIcons name="lock" size={14} color={C.muted} />
          <T small muted style={{ flex: 1 }}>
            No API key ships in this app. Coingecko calls go through the proxy, which holds the key.
          </T>
        </View>
      </Card>
      <Attribution />
    </Screen>
  )
}

function Thr({ label, value, options, onPick, suffix = '', fmt }: { label: string; value: number; options: number[]; onPick: (v: number) => void; suffix?: string; fmt?: (v: number) => string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <T style={{ marginBottom: 6 }}>{label}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {options.map((o) => (
          <Chip key={o} label={fmt ? fmt(o) : `${o}${suffix}`} active={value === o} onPress={() => onPick(o)} />
        ))}
      </View>
    </View>
  )
}
