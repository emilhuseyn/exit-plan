import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import React, { useRef } from 'react'
import { View } from 'react-native'
import { Btn, C, T } from '@/components/ui'
import { isValidAddress } from '@/lib/rpc'
import { setState, getState } from '@/lib/store'

// Accepts a bare address or a Solana Pay / wallet URI ("solana:<address>?...").
function extractAddress(data: string): string | null {
  const s = data.trim().replace(/^solana:/i, '').split(/[?&#/]/)[0]
  return isValidAddress(s) ? s : null
}

export default function ScanScreen() {
  const [perm, request] = useCameraPermissions()
  const done = useRef(false)
  if (!perm) return <View style={{ flex: 1, backgroundColor: C.bg }} />
  if (!perm.granted)
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: 20, justifyContent: 'center', gap: 12 }}>
        <T>Scan a wallet address QR code (a poster, a screen, a friend's phone) to see what that bag is really worth.</T>
        <Btn title="Allow camera" icon="photo-camera" onPress={() => void request()} />
      </View>
    )
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return
          const a = extractAddress(data)
          if (!a) return
          done.current = true
          void setState(() => ({ viewAddress: a })).then(() => {
            void getState()
            router.back()
          })
        }}
      />
      <View style={{ position: 'absolute', bottom: 40, left: 20, right: 20, backgroundColor: '#000a', borderRadius: 12, padding: 12 }}>
        <T style={{ textAlign: 'center' }}>Point at a Solana address QR code</T>
      </View>
    </View>
  )
}
