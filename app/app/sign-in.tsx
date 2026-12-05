import { router } from 'expo-router'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { useAuth } from '@/components/auth/auth-provider'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Text, View } from 'react-native'
import { useState } from 'react'
import { showError } from '@/utils/show-error'
import { Btn, C, T } from '@/components/ui'

export default function SignIn() {
  const { signIn } = useAuth()
  const [isSigningIn, setIsSigningIn] = useState(false)

  async function handleSignIn() {
    if (isSigningIn) return
    setIsSigningIn(true)
    try {
      await signIn()
      router.replace('/')
    } catch (error) {
      showError('Could not connect', error)
    } finally {
      setIsSigningIn(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'space-between', padding: 20 }}>
      <View />
      <View style={{ gap: 18 }}>
        <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: '#1D7A3A', alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name="directions-run" size={40} color="#fff" />
        </View>
        <Text style={{ color: C.text, fontSize: 40, fontWeight: '900', letterSpacing: -1 }}>Exit Plan</Text>
        <T style={{ fontSize: 18, lineHeight: 26 }}>
          What your Solana bag is <Text style={{ color: C.exit, fontWeight: '800' }}>really</Text> worth, and a pre-signed way out.
        </T>
        <View style={{ gap: 8 }}>
          {[
            ['account-balance-wallet', 'Paper value vs. the USDC you would actually get'],
            ['notifications-active', 'Phone alarms when a token’s exit door narrows'],
            ['bolt', 'Sign a stop-loss once; your phone fires it, no bot holds your keys'],
          ].map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <MaterialIcons name={icon as any} size={18} color={C.exit} />
              <T muted style={{ flex: 1 }}>
                {text}
              </T>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <Btn title={isSigningIn ? 'Opening wallet...' : 'Connect wallet'} icon="link" busy={isSigningIn} onPress={() => void handleSignIn()} />
        <T small muted style={{ textAlign: 'center' }}>
          Mobile Wallet Adapter. Exit Plan never sees your keys.
        </T>
      </View>
    </SafeAreaView>
  )
}
