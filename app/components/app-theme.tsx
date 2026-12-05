import { PropsWithChildren } from 'react'
import { DarkTheme, ThemeProvider } from 'expo-router'
import { C } from '@/components/ui'

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, border: C.line, primary: C.exit, text: C.text },
}

export function useAppTheme() {
  return { colorScheme: 'dark' as const, isDark: true, theme }
}

export function AppTheme({ children }: PropsWithChildren) {
  return <ThemeProvider value={theme}>{children}</ThemeProvider>
}
