/// <reference types="vite/client" />

import type { ClipForgeApi } from '@shared/ipc-api'

declare global {
  interface Window {
    api: ClipForgeApi
  }
}

export {}
