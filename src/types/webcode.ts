export type SettingsCategoryId =
  | 'general'
  | 'editor'
  | 'languages'
  | 'autosave'
  | 'mysql'
  | 'pwa'

export type ProjectPresetId = 'web-vanilla' | 'vue3-ts' | 'node-mysql'
export type WcoDisplayMode = 'auto' | 'standalone' | 'window-controls-overlay'

export interface MySqlAutoSaveSettings {
  enabled: boolean
  endpointUrl: string
  workspaceKey: string
  timeoutMs: number
}

export interface EditorSettings {
  welcomeAccepted: boolean
  bootRingDurationMs: number
  showBootSteps: boolean
  fontSizePx: number
  tabSize: number
  lineWrap: boolean
  showLineNumbers: boolean
  highlightActiveLine: boolean
  defaultPreset: ProjectPresetId
  enableVueTsSupport: boolean
  enableSqlSupport: boolean
  autoSaveEnabled: boolean
  autoSaveDelayMs: number
  saveToLocalStorage: boolean
  mysql: MySqlAutoSaveSettings
  pwaDisplayMode: WcoDisplayMode
  enableWcoTitlebar: boolean
  compactMobileHeader: boolean
}

export interface WebCodeBackupFileItem {
  filePath: string
  content: string
  updatedAt?: string
}

export interface WebCodeBackupJson {
  app: 'WebCode'
  schemaVersion: 1
  exportedAt: string
  settings: EditorSettings
  files?: WebCodeBackupFileItem[]
}

export interface EditorTab {
  id: string
  filePath: string
  content: string
  isWelcome?: boolean
}
