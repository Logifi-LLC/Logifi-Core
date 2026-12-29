import { createBridgeBackedImporter } from './baseDriver'
import type { ProviderImporter } from '../types'

export const LogifiNativeImporterDriver: ProviderImporter = createBridgeBackedImporter({
  provider: 'logifi_native',
  bridgeSource: 'logifi-native',
})
