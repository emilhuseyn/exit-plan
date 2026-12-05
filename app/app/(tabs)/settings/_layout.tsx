import { Stack } from 'expo-router'
import React from 'react'
import { C } from '@/components/ui'

export default function SettingsLayout() {
  return (
    <Stack screenOptions={{ headerTitle: 'Settings', headerStyle: { backgroundColor: C.bg }, headerTintColor: C.text, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="index" />
    </Stack>
  )
}
