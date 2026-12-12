<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { EditorState, Compartment, Extension } from '@codemirror/state'
import { EditorView, lineNumbers, highlightActiveLine, keymap } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import BootRingOverlay from './components/BootRingOverlay.vue'
import SettingsModal from './components/SettingsModal.vue'
import type { EditorSettings, EditorTab, WebCodeBackupFileItem } from './types/webcode'
import {
  DEFAULT_WEBCODE_SETTINGS,
  normalizeSettings,
  createWebCodeBackupJson,
  downloadWebCodeBackupJson,
  parseWebCodeBackupJson
} from './utils/webcodeBackup'

const SETTINGS_STORAGE_KEY = 'webcode_full_settings_v1'
const FILES_STORAGE_KEY = 'webcode_full_files_v1'

const INITIAL_FILES: WebCodeBackupFileItem[] = [
  {
    filePath: 'src/App.vue',
    content: [
      '<script setup lang="ts">',
      "import { ref } from 'vue'",
      "const title = ref<string>('WebCode')",
      '</script>',
      '',
      '<template>',
      '  <main>',
      '    <h1>{{ title }}</h1>',
      '  </main>',
      '</template>',
      ''
    ].join('\n')
  },
  {
    filePath: 'database/autosave.sql',
    content: 'SELECT file_path, updated_at FROM editor_files ORDER BY updated_at DESC;'
  }
]

function loadInitialSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return structuredClone(DEFAULT_WEBCODE_SETTINGS)
    return normalizeSettings(JSON.parse(raw) as Partial<EditorSettings>)
  } catch {
    return structuredClone(DEFAULT_WEBCODE_SETTINGS)
  }
}

function loadInitialFiles(): WebCodeBackupFileItem[] {
  try {
    const raw = localStorage.getItem(FILES_STORAGE_KEY)
    if (!raw) return structuredClone(INITIAL_FILES)
    const parsed = JSON.parse(raw) as WebCodeBackupFileItem[]
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : structuredClone(INITIAL_FILES)
  } catch {
    return structuredClone(INITIAL_FILES)
  }
}

const isBooting = ref<boolean>(true)
const settings = ref<EditorSettings>(loadInitialSettings())
const files = ref<WebCodeBackupFileItem[]>(loadInitialFiles())
const isSettingsOpen = ref<boolean>(false)
const statusText = ref<string>('準備完了')
const tabs = ref<EditorTab[]>([])
const activeTabId = ref<string>('')

const activeTab = computed<EditorTab | undefined>(() =>
  tabs.value.find((t) => t.id === activeTabId.value)
)

const editorHostRef = ref<HTMLDivElement | null>(null)
const quickJsonInputRef = ref<HTMLInputElement | null>(null)
let editorView: EditorView | null = null
const langCompartment = new Compartment()
const displayCompartment = new Compartment()
let saveTimer: number | undefined

function notifyStatus(msg: string): void {
  statusText.value = msg
}

function resolveLanguage(filePath: string): Extension {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.vue') || lower.endsWith('.html')) return html()
  if (lower.endsWith('.css')) return css()
  if (lower.endsWith('.json')) return json()
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return javascript({ typescript: true, jsx: lower.endsWith('.tsx') })
  }
  return javascript()
}

function buildDisplayExtensions(): Extension[] {
  const exts: Extension[] = []
  if (settings.value.showLineNumbers) exts.push(lineNumbers())
  if (settings.value.highlightActiveLine) exts.push(highlightActiveLine())
  if (settings.value.lineWrap) exts.push(EditorView.lineWrapping)
  exts.push(
    EditorView.theme({
      '&': { fontSize: `${settings.value.fontSizePx}px`, height: '100%' },
      '.cm-scroller': { overflow: 'auto' }
    })
  )
  return exts
}

function openFile(file: WebCodeBackupFileItem): void {
  const existing = tabs.value.find((t) => !t.isWelcome && t.filePath === file.filePath)
  if (existing) {
    existing.content = file.content
    activeTabId.value = existing.id
    window.requestAnimationFrame(() => syncEditor())
    return
  }
  const newTab: EditorTab = {
    id: `file-${file.filePath}`,
    filePath: file.filePath,
    content: file.content
  }
  tabs.value.push(newTab)
  activeTabId.value = newTab.id
  window.requestAnimationFrame(() => syncEditor())
}

function initTabs(): void {
  if (!settings.value.welcomeAccepted) {
    tabs.value = [{ id: 'welcome', filePath: 'ようこそ', content: '', isWelcome: true }]
    activeTabId.value = 'welcome'
  } else {
    openFile(files.value[0])
  }
}

function acceptWelcome(): void {
  settings.value.welcomeAccepted = true
  tabs.value = tabs.value.filter((t) => !t.isWelcome)
  openFile(files.value[0])
}

function persistLocalFiles(): void {
  if (!settings.value.saveToLocalStorage) return
  try {
    localStorage.setItem(FILES_STORAGE_KEY, JSON.stringify(files.value))
  } catch {
    // 容量制限時は無視
  }
}

function scheduleAutoSave(filePath: string, content: string): void {
  if (!settings.value.autoSaveEnabled) return
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(async () => {
    persistLocalFiles()
    if (settings.value.mysql.enabled && settings.value.mysql.endpointUrl.trim()) {
      const controller = new AbortController()
      const timeoutId = window.setTimeout(() => controller.abort(), settings.value.mysql.timeoutMs)
      try {
        const res = await fetch(settings.value.mysql.endpointUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            workspaceKey: settings.value.mysql.workspaceKey,
            filePath,
            content
          })
        })
        if (res.ok) {
          notifyStatus(`MySQL 保存済み (${filePath})`)
          return
        }
      } catch {
        // ローカル退避で継続
      } finally {
        window.clearTimeout(timeoutId)
      }
    }
    notifyStatus(`保存済み (${filePath})`)
  }, settings.value.autoSaveDelayMs)
}

function syncEditor(): void {
  const current = activeTab.value
  if (!current || current.isWelcome) return

  if (!editorView && editorHostRef.value) {
    const state = EditorState.create({
      doc: current.content,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        langCompartment.of(resolveLanguage(current.filePath)),
        displayCompartment.of(buildDisplayExtensions()),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && activeTab.value && !activeTab.value.isWelcome) {
            const nextDoc = update.state.doc.toString()
            activeTab.value.content = nextDoc
            const item = files.value.find((f) => f.filePath === activeTab.value?.filePath)
            if (item) item.content = nextDoc
            scheduleAutoSave(activeTab.value.filePath, nextDoc)
          }
        })
      ]
    })
    editorView = new EditorView({ state, parent: editorHostRef.value })
    return
  }

  if (editorView) {
    editorView.dispatch({
      changes: { from: 0, to: editorView.state.doc.length, insert: current.content },
      effects: [
        langCompartment.reconfigure(resolveLanguage(current.filePath)),
        displayCompartment.reconfigure(buildDisplayExtensions())
      ]
    })
  }
}

function handleQuickExport(): void {
  const backup = createWebCodeBackupJson(settings.value, files.value)
  const name = downloadWebCodeBackupJson(backup)
  notifyStatus(`JSON 書き出し完了: ${name}`)
}

function handleQuickImportClick(): void {
  quickJsonInputRef.current?.click()
}

async function handleQuickImportFile(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  try {
    const parsed = parseWebCodeBackupJson(await file.text())
    settings.value = parsed.settings
    if (parsed.files && parsed.files.length > 0) {
      files.value = parsed.files
      persistLocalFiles()
      openFile(files.value[0])
    }
    notifyStatus('JSON バックアップを復元しました')
  } catch (err) {
    notifyStatus(`復元失敗: ${err instanceof Error ? err.message : '形式不正'}`)
  } finally {
    if (input) input.value = ''
  }
}

watch(
  settings,
  (next) => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // 無視
    }
    if (editorView) {
      editorView.dispatch({ effects: displayCompartment.reconfigure(buildDisplayExtensions()) })
    }
  },
  { deep: true }
)

watch(activeTabId, () => {
  window.requestAnimationFrame(() => syncEditor())
})

onMounted(() => {
  initTabs()
  window.setTimeout(() => {
    isBooting.value = false
    window.requestAnimationFrame(() => syncEditor())
  }, 950)
})

onBeforeUnmount(() => {
  window.clearTimeout(saveTimer)
  editorView?.destroy()
})
</script>

<template>
  <div class="wc-shell">
    <BootRingOverlay
      :visible="isBooting"
      brand-name="WebCode"
      :cycle-duration-ms="settings.bootRingDurationMs"
      :show-steps="settings.showBootSteps"
    />

    <header class="wc-menubar" :class="{ 'is-wco': settings.enableWcoTitlebar }">
      <span class="wc-brand">WebCode</span>
      <button type="button" class="wc-btn" @click="isSettingsOpen = true">設定</button>
      <button type="button" class="wc-btn" @click="handleQuickExport">JSON 出力</button>
      <button type="button" class="wc-btn" @click="handleQuickImportClick">JSON 読込</button>
      <input
        ref="quickJsonInputRef"
        type="file"
        accept=".json,application/json"
        class="wc-hidden"
        @change="handleQuickImportFile"
      />
      <span class="wc-status">{{ statusText }}</span>
    </header>

    <div class="wc-workspace">
      <aside class="wc-sidebar">
        <div class="wc-side-title">ファイル</div>
        <button
          v-for="f in files"
          :key="f.filePath"
          type="button"
          class="wc-file-btn"
          @click="openFile(f)"
        >
          {{ f.filePath }}
        </button>
      </aside>

      <section class="wc-editor-pane">
        <div class="wc-tabbar" role="tablist">
          <button
            v-for="t in tabs"
            :key="t.id"
            type="button"
            role="tab"
            class="wc-tab"
            :class="{ 'is-active': t.id === activeTabId }"
            @click="activeTabId = t.id"
          >
            {{ t.filePath }}
          </button>
        </div>

        <div class="wc-stage">
          <div v-if="activeTab?.isWelcome" class="wc-welcome">
            <h2>WebCode へようこそ</h2>
            <p>HTML/CSS/JS・Vue 3 + TypeScript・Node.js/npm・SQL（MySQL自動保存）対応 PWA エディター</p>
            <button type="button" class="wc-primary" @click="acceptWelcome">許可する</button>
          </div>
          <div v-else ref="editorHostRef" class="wc-cm" />
        </div>
      </section>
    </div>

    <SettingsModal
      :open="isSettingsOpen"
      :settings="settings"
      :files="files"
      @close="isSettingsOpen = false"
      @update-settings="(next) => { settings = next }"
      @restore-files="(nextFiles) => { files = nextFiles; persistLocalFiles(); openFile(files[0]) }"
      @notify="notifyStatus"
    />
  </div>
</template>

<style scoped>
.wc-shell { display: flex; flex-direction: column; height: 100vh; background: #0f172a; color: #f8fafc; }
.wc-menubar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: #1e293b; border-bottom: 1px solid #334155; }
.wc-menubar.is-wco { padding-left: calc(env(titlebar-area-x, 0px) + 10px); min-height: env(titlebar-area-height, 36px); }
.wc-brand { font-weight: 700; margin-right: 4px; }
.wc-btn { padding: 4px 10px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-size: 12px; cursor: pointer; }
.wc-status { margin-left: auto; font-size: 12px; color: #94a3b8; }
.wc-workspace { flex: 1; min-height: 0; display: grid; grid-template-columns: 200px 1fr; }
.wc-sidebar { background: #111827; border-right: 1px solid #1f2937; padding: 8px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; }
.wc-side-title { font-size: 11px; color: #94a3b8; padding: 4px 6px; }
.wc-file-btn { text-align: left; padding: 6px 8px; border: none; border-radius: 6px; background: transparent; color: #e2e8f0; font-size: 12px; cursor: pointer; }
.wc-file-btn:hover { background: #1e293b; }
.wc-editor-pane { min-width: 0; display: flex; flex-direction: column; }
.wc-tabbar { display: flex; gap: 4px; padding: 4px 8px; background: #111827; border-bottom: 1px solid #1f2937; overflow-x: auto; }
.wc-tab { padding: 6px 12px; border: none; border-radius: 6px 6px 0 0; background: transparent; color: #94a3b8; font-size: 12px; cursor: pointer; white-space: nowrap; }
.wc-tab.is-active { background: #1e293b; color: #fff; }
.wc-stage { flex: 1; min-height: 0; }
.wc-cm { height: 100%; }
.wc-welcome { padding: 36px 20px; text-align: center; }
.wc-primary { margin-top: 12px; padding: 8px 18px; border-radius: 8px; border: none; background: #2563eb; color: #fff; font-weight: 600; cursor: pointer; }
.wc-hidden { display: none; }
@media (max-width: 640px) { .wc-workspace { grid-template-columns: 1fr; } .wc-sidebar { display: none; } }
</style>
