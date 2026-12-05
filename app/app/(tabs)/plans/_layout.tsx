import { Stack } from 'expo-router'
import React from 'react'
import { C } from '@/components/ui'

export default function Layout() {
  return <Stack screenOptions={{ headerStyle: { backgroundColor: C.bg }, headerTintColor: C.text, headerTitleStyle: { fontWeight: '800' }, contentStyle: { backgroundColor: C.bg } }} />
}
