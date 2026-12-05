import { Cluster } from '@/components/cluster/cluster'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { DEVNET_RPC, MAINNET_RPC } from '@/lib/config'

export class AppConfig {
  static name = 'Exit Plan'
  static uri = 'https://exit-plan-proxy.vercel.app'
  static clusters: Cluster[] = [
    {
      id: 'solana:mainnet',
      name: 'Mainnet',
      endpoint: MAINNET_RPC,
      network: ClusterNetwork.Mainnet,
    },
    {
      id: 'solana:devnet',
      name: 'Devnet',
      endpoint: DEVNET_RPC,
      network: ClusterNetwork.Devnet,
    },
  ]
}
