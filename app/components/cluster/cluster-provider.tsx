import { createContext, ReactNode, useContext, useMemo } from 'react'
import { AppConfig } from '@/constants/app-config'
import { Cluster } from '@/components/cluster/cluster'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { setState, useStore } from '@/lib/store'

export interface ClusterProviderContext {
  selectedCluster: Cluster
  clusters: Cluster[]
  setSelectedCluster: (cluster: Cluster) => void

  getExplorerUrl(path: string): string
}

const Context = createContext<ClusterProviderContext>({} as ClusterProviderContext)

// The selected cluster follows the persisted network setting (Mainnet for real
// exits, Devnet for the rehearsal).
export function ClusterProvider({ children }: { children: ReactNode }) {
  const network = useStore((s) => s.network)
  const selectedCluster = AppConfig.clusters.find((c) => (network === 'devnet' ? c.network === ClusterNetwork.Devnet : c.network === ClusterNetwork.Mainnet))!
  const value: ClusterProviderContext = useMemo(
    () => ({
      selectedCluster,
      clusters: AppConfig.clusters,
      setSelectedCluster: (cluster: Cluster) => void setState(() => ({ network: cluster.network === ClusterNetwork.Devnet ? 'devnet' : 'mainnet' })),
      getExplorerUrl: (path: string) => `https://explorer.solana.com/${path}${getClusterUrlParam(selectedCluster)}`,
    }),
    [selectedCluster],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useCluster() {
  return useContext(Context)
}

export function explorerTx(sig: string, network: 'mainnet' | 'devnet') {
  return `https://explorer.solana.com/tx/${sig}${network === 'devnet' ? '?cluster=devnet' : ''}`
}

export function explorerAccount(addr: string, network: 'mainnet' | 'devnet') {
  return `https://explorer.solana.com/address/${addr}${network === 'devnet' ? '?cluster=devnet' : ''}`
}

function getClusterUrlParam(cluster: Cluster): string {
  let suffix = ''
  switch (cluster.network) {
    case ClusterNetwork.Devnet:
      suffix = 'devnet'
      break
    case ClusterNetwork.Mainnet:
      suffix = ''
      break
    case ClusterNetwork.Testnet:
      suffix = 'testnet'
      break
    default:
      suffix = `custom&customUrl=${encodeURIComponent(cluster.endpoint)}`
      break
  }

  return suffix.length ? `?cluster=${suffix}` : ''
}
