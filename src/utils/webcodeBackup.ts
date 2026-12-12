import type { EditorSettings, WebCodeBackupFileItem, WebCodeBackupJson } from '../types/webcode'

export const WEBCODE_BACKUP_APP_ID = 'WebCode' as const
export const WEBCODE_BACKUP_SCHEMA_VERSION = 1 as const

export const DEFAULT_WEBCODE_SETTINGS: EditorSettings = {
  welcomeAccepted: false,
  bootRingDurationMs: 2200,
  showBootSteps: true,
  fontSizePx: 14,
  tabSize: 2,
  lineWrap: true,
  showLineNumbers: true,
  highlightActiveLine: true,
  defaultPreset: 'vue3-ts',
  enableVueTsSupport: true,
  enableSqlSupport: true,
  autoSaveEnabled: true,
  autoSaveDelayMs: 600,
  saveToLocalStorage: true,
  mysql: {
    enabled: false,
    endpointUrl: '/api/autosave',
    workspaceKey: 'webcode-default-workspace',
    timeoutMs: 5000
  },
  pwaDisplayMode: 'auto',
  enableWcoTitlebar: true,
  compactMobileHeader: true
}

export function normalizeSettings(partial?: Partial<EditorSettings> | null): EditorSettings {
  const base = structuredClone(DEFAULT_WEBCODE_SETTINGS)
  if (!partial || typeof partial !== 'object') return base
  return {
    ...base,
    ...partial,
    mysql: {
      ...base.mysql,
      ...(partial.mysql ?? {})
    }
  }
}

export function createWebCodeBackupJson(
  settings: EditorSettings,
  files?: WebCodeBackupFileItem[]
): WebCodeBackupJson {
  return {
    app: WEBCODE_BACKUP_APP_ID,
    schemaVersion: WEBCODE_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: normalizeSettings(settings),
    ...(files && files.length > 0 ? { files: structuredClone(files) } : {})
  }
}

export function downloadWebCodeBackupJson(backup: WebCodeBackupJson): string {
  const jsonText = JSON.stringify(backup, null, 2)
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const datePart = backup.exportedAt.slice(0, 10)
  const filename = `webcode-backup-${datePart}.json`

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}

export function parseWebCodeBackupJson(rawText: string): WebCodeBackupJson {
  const parsed: unknown = JSON.parse(rawText)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('JSON ルートがオブジェクトではありません。')
  }

  const candidate = parsed as Partial<WebCodeBackupJson>
  if (candidate.app !== WEBCODE_BACKUP_APP_ID) {
    throw new Error('WebCode バックアップ JSON ではありません。')
  }
  if (typeof candidate.schemaVersion !== 'number' || candidate.schemaVersion < 1) {
    throw new Error('スキーマバージョンが不正です。')
  }
  if (typeof candidate.settings !== 'object' || candidate.settings === null) {
    throw new Error('settings データが含まれていません。')
  }

  const normalizedFiles: WebCodeBackupFileItem[] | undefined = Array.isArray(candidate.files)
    ? candidate.files
        .filter(
          (item): item is WebCodeBackupFileItem =>
            typeof item === 'object' &&
            item !== null &&
            typeof item.filePath === 'string' &&
            typeof item.content === 'string'
        )
        .map((item) => ({
          filePath: item.filePath,
          content: item.content,
          ...(typeof item.updatedAt === 'string' ? { updatedAt: item.updatedAt } : {})
        }))
    : undefined

  return {
    app: WEBCODE_BACKUP_APP_ID,
    schemaVersion: WEBCODE_BACKUP_SCHEMA_VERSION,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    settings: normalizeSettings(candidate.settings),
    ...(normalizedFiles ? { files: normalizedFiles } : {})
  }
}
