import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Image } from 'expo-image'
import React, { PropsWithChildren, ReactNode } from 'react'
import { ActivityIndicator, Alert, AlertButton, AppState, Linking, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native'
import { CG_ATTRIBUTION_URL } from '@/lib/config'
import type { Door } from '@/lib/exit'

// An Alert raised while the wallet activity is still closing is dropped on
// Android, so results that arrive from the wallet wait until the app is in front.
export async function alertWhenActive(title: string, message?: string, buttons?: AlertButton[]) {
  if (AppState.currentState !== 'active') {
    await new Promise<void>((resolve) => {
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') {
          sub.remove()
          resolve()
        }
      })
    })
  }
  await new Promise((r) => setTimeout(r, 400))
  Alert.alert(title, message, buttons)
}

export const C = {
  bg: '#0B0F14',
  card: '#121922',
  card2: '#18212C',
  line: '#223040',
  text: '#E8EEF5',
  muted: '#8A97A6',
  dim: '#5B6878',
  exit: '#F5B400',
  green: '#2BD17E',
  amber: '#FFB020',
  red: '#FF5C5C',
  blue: '#5AA9FF',
}

export function Screen({ children, refreshing, onRefresh, style }: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void; style?: StyleProp<ViewStyle> }>) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: 40 }, style]}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.exit} colors={[C.exit]} progressBackgroundColor={C.card} /> : undefined}
    >
      {children}
    </ScrollView>
  )
}

export function Card({ children, style, title, right }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; title?: string; right?: ReactNode }>) {
  return (
    <View style={[s.card, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <T style={s.cardTitle}>{title}</T>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  )
}

export function T({ children, style, muted, small, bold, mono, numberOfLines }: PropsWithChildren<{ style?: StyleProp<TextStyle>; muted?: boolean; small?: boolean; bold?: boolean; mono?: boolean; numberOfLines?: number }>) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ color: muted ? C.muted : C.text, fontSize: small ? 12.5 : 15, lineHeight: small ? 17 : 21 }, bold && { fontWeight: '700' }, mono && { fontFamily: 'monospace' }, style]}
    >
      {children}
    </Text>
  )
}

export function Big({ children, color, size = 30 }: PropsWithChildren<{ color?: string; size?: number }>) {
  return <Text style={{ color: color ?? C.text, fontSize: size, fontWeight: '800', letterSpacing: -0.5 }}>{children}</Text>
}

export function Btn({ title, onPress, kind = 'primary', icon, disabled, busy, style }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'quiet'; icon?: keyof typeof MaterialIcons.glyphMap; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'primary' ? C.exit : kind === 'danger' ? '#3A1518' : kind === 'quiet' ? C.card2 : 'transparent'
  const fg = kind === 'primary' ? '#151000' : kind === 'danger' ? C.red : C.text
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: C.line },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <MaterialIcons name={icon} size={18} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{title}</Text>
    </Pressable>
  )
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: active ? C.exit : C.line, backgroundColor: active ? '#2A2205' : 'transparent' }}>
      <Text style={{ color: active ? C.exit : C.muted, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  )
}

export const DOOR: Record<Door, { label: string; color: string; bg: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
  open: { label: 'Exit open', color: C.green, bg: '#0E2A1D', icon: 'check-circle' },
  narrowing: { label: 'Narrowing', color: C.amber, bg: '#2E2209', icon: 'warning' },
  closing: { label: 'Closing', color: C.red, bg: '#33131A', icon: 'block' },
  unknown: { label: 'Not quoted', color: C.muted, bg: C.card2, icon: 'help-outline' },
}

export function DoorBadge({ door, big }: { door: Door; big?: boolean }) {
  const d = DOOR[door]
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: d.bg, paddingVertical: big ? 6 : 3, paddingHorizontal: big ? 10 : 7, borderRadius: 8, alignSelf: 'flex-start' }}>
      <MaterialIcons name={d.icon} size={big ? 16 : 12} color={d.color} />
      <Text style={{ color: d.color, fontWeight: '700', fontSize: big ? 14 : 11.5 }}>{d.label}</Text>
    </View>
  )
}

export function TokenIcon({ uri, symbol, size = 36 }: { uri?: string | null; symbol: string; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.card2 }} />
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.muted, fontWeight: '800', fontSize: size * 0.36 }}>{symbol.slice(0, 2).toUpperCase()}</Text>
    </View>
  )
}

export function KV({ k, v, color }: { k: string; v: ReactNode; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, gap: 12 }}>
      <T muted style={{ flexShrink: 0, maxWidth: '55%' }}>
        {k}
      </T>
      {typeof v === 'string' || typeof v === 'number' ? <T style={{ color: color ?? C.text, fontWeight: '600', textAlign: 'right', flex: 1 }}>{v}</T> : v}
    </View>
  )
}

// Required on every screen that shows CoinGecko data.
export function Attribution({ source, extra }: { source?: string; extra?: string }) {
  const label = source === 'coingecko-pro' ? 'Analyst API' : source === 'geckoterminal-public' ? 'public onchain API' : source ? source : null
  return (
    <Pressable onPress={() => Linking.openURL(CG_ATTRIBUTION_URL)} style={{ alignItems: 'center', paddingVertical: 10, gap: 2 }}>
      <Text style={{ color: C.muted, fontSize: 12.5 }}>
        Data by <Text style={{ color: '#8DC63F', fontWeight: '700', textDecorationLine: 'underline' }}>Coingecko API</Text>
        {label ? <Text style={{ color: C.dim }}>{`  (${label})`}</Text> : null}
      </Text>
      {extra ? <Text style={{ color: C.dim, fontSize: 11.5 }}>{extra}</Text> : null}
    </Pressable>
  )
}

export function Bar({ exit, paper }: { exit: number; paper: number }) {
  const f = paper > 0 ? Math.max(0, Math.min(1, exit / paper)) : 0
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: paper > 0 ? '#3A1518' : C.line, overflow: 'hidden', flexDirection: 'row' }}>
      <View style={{ width: `${f * 100}%`, backgroundColor: C.green }} />
    </View>
  )
}

export function Loading({ text }: { text?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
      <ActivityIndicator color={C.exit} size="large" />
      {text ? <T muted>{text}</T> : null}
    </View>
  )
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.line },
  cardTitle: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
})
