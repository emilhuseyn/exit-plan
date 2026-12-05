import { PortalHost } from '@rn-primitives/portal'
import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { router, Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useCallback, useEffect } from 'react'
import * as SplashScreen from 'expo-splash-screen'
import { AppState, View } from 'react-native'
import { AppSplashController } from '@/components/app-splash-controller'
import { useAuth } from '@/components/auth/auth-provider'
import { guardHasWork, registerGuardTask, runGuard, setupNotifications } from '@/lib/guard'
import { loadState } from '@/lib/store'
import { C } from '@/components/ui'

SplashScreen.preventAutoHideAsync()

function useGuard() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    loadState().then(() => {
      setupNotifications().catch(() => {})
      registerGuardTask().catch(() => {})
    })
    const tick = () => {
      if (AppState.currentState === 'active' && guardHasWork()) runGuard('foreground')
    }
    timer = setInterval(tick, 30_000)
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url
      if (typeof url === 'string') router.push(url as any)
    })
    return () => {
      if (timer) clearInterval(timer)
      sub.remove()
    }
  }, [])
}

export default function RootLayout() {
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  })
  useGuard()

  const onLayoutRootView = useCallback(async () => {
    if (loaded) await SplashScreen.hideAsync()
  }, [loaded])

  if (!loaded) return null

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }} onLayout={onLayoutRootView}>
      <AppProviders>
        <AppSplashController />
        <RootNavigator />
        <StatusBar style="light" />
      </AppProviders>
      <PortalHost />
    </View>
  )
}

function RootNavigator() {
  const { isAuthenticated } = useAuth()
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Protected guard={isAuthenticated}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scan" options={{ presentation: 'modal', headerShown: true, title: 'Scan a wallet QR', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.text }} />
        <Stack.Screen name="+not-found" />
      </Stack.Protected>
      <Stack.Protected guard={!isAuthenticated}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  )
}
