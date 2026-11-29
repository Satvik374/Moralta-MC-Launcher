/// <reference types="vite/client" />
import type { LauncherBridge } from '@shared/defaults'

declare global {
  interface Window {
    launcher: LauncherBridge
  }
}

export {}
