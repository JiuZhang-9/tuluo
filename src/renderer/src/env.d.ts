import type { TuluoApi } from '@shared/api'

declare global {
  interface Window {
    tuluo: TuluoApi
  }
}

export {}
