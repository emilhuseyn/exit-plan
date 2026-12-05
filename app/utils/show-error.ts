import { ToastAndroid } from 'react-native'
import { formatError } from '@/utils/format-error'

/** Surface a failed wallet or RPC action to the user instead of leaving it in the console. */
export function showError(title: string, error: unknown) {
  ToastAndroid.show(`${title}: ${formatError(error)}`, ToastAndroid.LONG)
}
