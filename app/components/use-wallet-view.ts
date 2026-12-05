import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useQuery } from '@tanstack/react-query'
import { VersionedTransaction } from '@solana/web3.js'
import { useMemo } from 'react'
import { buildBag } from '@/lib/exit'
import { Signer } from '@/lib/plans'
import { useStore } from '@/lib/store'

// The bag on screen is the connected wallet, or any address the user chose to
// look at (read-only).
// After a restart wallet-ui restores the account from its JSON cache: publicKey
// is revived as a PublicKey but address comes back as a plain string.
export function accountAddress(account: { address: unknown; publicKey?: unknown } | null | undefined): string | null {
  if (!account) return null
  const k: any = account.publicKey ?? account.address
  return typeof k === 'string' ? k : (k?.toBase58?.() ?? null)
}

export function useWalletView() {
  const { account } = useMobileWallet()
  const viewAddress = useStore((s) => s.viewAddress)
  const own = accountAddress(account)
  const address = viewAddress ?? own
  return { address, own, isOwn: !!own && address === own }
}

export function useBag(address: string | null, onProgress?: (m: string) => void) {
  return useQuery({
    queryKey: ['bag', address],
    queryFn: () => buildBag(address!, onProgress),
    enabled: !!address,
    staleTime: 60_000,
    retry: 1,
  })
}

export function useSigner(): Signer {
  const { signAndSendTransactions, signTransactions } = useMobileWallet()
  return useMemo(
    () => ({
      signAndSend: async (tx: VersionedTransaction, minContextSlot: number) => {
        const sig = await signAndSendTransactions(tx, minContextSlot)
        return typeof sig === 'string' ? sig : (sig as any)[0]
      },
      sign: async (tx: VersionedTransaction) => {
        const out = await signTransactions(tx)
        return (Array.isArray(out) ? out[0] : out) as VersionedTransaction
      },
    }),
    [signAndSendTransactions, signTransactions],
  )
}
