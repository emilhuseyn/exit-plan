import { Tabs } from 'expo-router'
import React from 'react'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { C } from '@/components/ui'
import { useStore } from '@/lib/store'

export default function TabLayout() {
  const armed = useStore((s) => s.plans.filter((p) => p.status === 'armed').length)
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.exit,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: { backgroundColor: C.bg, borderTopColor: C.line },
      }}
    >
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="bag" options={{ title: 'Bag', tabBarIcon: ({ color }) => <MaterialIcons size={26} name="account-balance-wallet" color={color as string} /> }} />
      <Tabs.Screen
        name="plans"
        options={{ title: 'Exit plans', tabBarBadge: armed || undefined, tabBarBadgeStyle: { backgroundColor: C.exit, color: '#000' }, tabBarIcon: ({ color }) => <MaterialIcons size={26} name="bolt" color={color as string} /> }}
      />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color }) => <MaterialIcons size={26} name="tune" color={color as string} /> }} />
    </Tabs>
  )
}
