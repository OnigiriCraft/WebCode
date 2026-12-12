<script setup lang="ts">
import { ref, computed } from 'vue'
import type { EditorSettings, SettingsCategoryId, WebCodeBackupFileItem } from '../types/webcode'
import {
  DEFAULT_WEBCODE_SETTINGS,
  createWebCodeBackupJson,
  downloadWebCodeBackupJson,
  parseWebCodeBackupJson
} from '../utils/webcodeBackup'

const props = defineProps<{
  open: boolean
  settings: EditorSettings
  files: WebCodeBackupFileItem[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update-settings', next: EditorSettings): void
  (e: 'restore-files', nextFiles: WebCodeBackupFileItem[]): void
  (e: 'notify', message: string): void
}>()

const activeCategory = ref<SettingsCategoryId>('general')
const searchQuery = ref<string>('')
const jsonInputRef = ref<HTMLInputElement | null>(null)
const isTestingApi = ref<boolean>(false)

const categories: { id: SettingsCategoryId; label: string; desc: string }[] = [
  { id: 'general', label: '全般・起動', desc: 'ようこそ画面・起動リング・JSONバックアップ' },
  { id: 'editor', label: 'エディター表示', desc: 'フォントサイズ・インデント・行表示' },
  { id: 'languages', label: '言語・プリセット', desc: 'HTML/CSS/JS・Vue 3 + TS・Node/npm・SQL' },
  { id: 'autosave', label: '自動保存', desc: '待機時間・ローカル退避' },
  { id: 'mysql', label: 'MySQL / Vercel', desc: 'サーバーレスAPI経由のDB自動保存' },
  { id: 'pwa', label: 'PWA / WCO', desc: 'Window Controls Overlay と表示設定' }
]

const filteredCategories = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return categories
  return categories.filter(
    (c) => c.label.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)
  )
})

const currentMeta = computed(
  () => categories.find((c) => c.id === activeCategory.value) ?? categories[0]
)

function patchSettings(mutator: (draft: EditorSettings) => void): void {
  const draft = structuredClone(props.settings)
  mutator(draft)
  emit('update-settings', draft)
}

function handleExportJson(): void {
  const payload = createWebCodeBackupJson(props.settings, props.files)
  const savedName = downloadWebCodeBackupJson(payload)
  emit('notify', `JSON バックアップを書き出しました: ${savedName}`)
}

function triggerImportJson(): void {
  jsonInputRef.current?.click()
}

async function handleImportJsonFile(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  try {
    const backup = parseWebCodeBackupJson(await file.text())
    emit('update-settings', backup.settings)
    if (backup.files && backup.files.length > 0) {
      emit('restore-files', backup.files)
    }
    emit('notify', `JSON バックアップを復元しました (${new Date(backup.exportedAt).toLocaleString()})`)
  } catch (err) {
    emit('notify', `JSON 読み込みエラー: ${err instanceof Error ? err.message : '形式不正'}`)
  } finally {
    if (input) input.value = ''
  }
}

async function testMySqlEndpoint(): Promise<void> {
  const endpoint = props.settings.mysql.endpointUrl.trim()
  const workspaceKey = props.settings.mysql.workspaceKey.trim()
  if (!endpoint || !workspaceKey) {
    emit('notify', 'エンドポイントURLとワークスペースキーを入力してください')
    return
  }

  isTestingApi.value = true
  try {
    const sep = endpoint.includes('?') ? '&' : '?'
    const res = await fetch(`${endpoint}${sep}workspaceKey=${encodeURIComponent(workspaceKey)}`)
    if (!res.ok) {
      emit('notify', `MySQL 疎通確認失敗 (HTTP ${res.status})`)
      return
    }
    emit('notify', 'MySQL 自動保存エンドポイントへの接続を確認しました')
  } catch (err) {
    emit('notify', `通信エラー: ${err instanceof Error ? err.message : '接続不可'}`)
  } finally {
    isTestingApi.value = false
  }
}

function resetAll(): void {
  emit('update-settings', structuredClone(DEFAULT_WEBCODE_SETTINGS))
  emit('notify', 'WebCode 設定を初期値に戻しました')
}
</script>

<template>
  <div v-if="open" class="wc-modal-backdrop" @click="emit('close')">
    <section class="wc-modal" role="dialog" aria-modal="true" aria-label="WebCode 設定" @click.stop>
      <header class="wc-modal-head">
        <div class="wc-head-left">
          <span class="wc-pill">WebCode</span>
          <h3>設定</h3>
        </div>
        <button type="button" class="wc-x-btn" aria-label="閉じる" @click="emit('close')">×</button>
      </header>

      <div class="wc-modal-body">
        <aside class="wc-cat-pane">
          <input
            v-model="searchQuery"
            type="search"
            class="wc-search"
            placeholder="カテゴリ検索..."
            aria-label="カテゴリ検索"
          />
          <button
            v-for="cat in filteredCategories"
            :key="cat.id"
            type="button"
            class="wc-cat-btn"
            :class="{ 'is-active': activeCategory === cat.id }"
            @click="activeCategory = cat.id"
          >
            <span class="wc-cat-title">{{ cat.label }}</span>
            <span class="wc-cat-sub">{{ cat.desc }}</span>
          </button>
        </aside>

        <div class="wc-detail-pane">
          <div class="wc-detail-top">
            <div>
              <h4>{{ currentMeta.label }}</h4>
              <p>{{ currentMeta.desc }}</p>
            </div>
            <button type="button" class="wc-btn-danger" @click="resetAll">全初期化</button>
          </div>

          <template v-if="activeCategory === 'general'">
            <label class="wc-row">
              <span>ようこそ画面を許可済みにする</span>
              <input
                type="checkbox"
                :checked="settings.welcomeAccepted"
                @change="patchSettings((d) => { d.welcomeAccepted = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>起動リング回転周期 (ms)</span>
              <input
                type="number"
                min="800"
                max="5000"
                step="100"
                :value="settings.bootRingDurationMs"
                @input="patchSettings((d) => { d.bootRingDurationMs = Number(($event.target as HTMLInputElement).value) || 2200 })"
              />
            </label>
            <div class="wc-row">
              <span>JSON バックアップ（書き出し・そのまま読み込み）</span>
              <div class="wc-btn-group">
                <button type="button" class="wc-btn" @click="handleExportJson">JSON 書き出し</button>
                <button type="button" class="wc-btn" @click="triggerImportJson">JSON 読み込み</button>
              </div>
              <input
                ref="jsonInputRef"
                type="file"
                accept=".json,application/json"
                class="wc-hidden"
                @change="handleImportJsonFile"
              />
            </div>
          </template>

          <template v-else-if="activeCategory === 'editor'">
            <label class="wc-row">
              <span>フォントサイズ (px)</span>
              <input
                type="number"
                min="10"
                max="28"
                :value="settings.fontSizePx"
                @input="patchSettings((d) => { d.fontSizePx = Number(($event.target as HTMLInputElement).value) || 14 })"
              />
            </label>
            <label class="wc-row">
              <span>行番号表示</span>
              <input
                type="checkbox"
                :checked="settings.showLineNumbers"
                @change="patchSettings((d) => { d.showLineNumbers = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>行の折り返し</span>
              <input
                type="checkbox"
                :checked="settings.lineWrap"
                @change="patchSettings((d) => { d.lineWrap = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>現在行ハイライト</span>
              <input
                type="checkbox"
                :checked="settings.highlightActiveLine"
                @change="patchSettings((d) => { d.highlightActiveLine = ($event.target as HTMLInputElement).checked })"
              />
            </label>
          </template>

          <template v-else-if="activeCategory === 'languages'">
            <label class="wc-row">
              <span>既定プロジェクト構成</span>
              <select
                :value="settings.defaultPreset"
                @change="patchSettings((d) => { d.defaultPreset = ($event.target as HTMLSelectElement).value as EditorSettings['defaultPreset'] })"
              >
                <option value="vue3-ts">Vue 3 + TypeScript</option>
                <option value="web-vanilla">HTML / CSS / JS</option>
                <option value="node-mysql">Node.js / npm + MySQL</option>
              </select>
            </label>
            <label class="wc-row">
              <span>Vue 3 + TypeScript（.vue / .ts）対応</span>
              <input
                type="checkbox"
                :checked="settings.enableVueTsSupport"
                @change="patchSettings((d) => { d.enableVueTsSupport = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>SQL（.sql）対応</span>
              <input
                type="checkbox"
                :checked="settings.enableSqlSupport"
                @change="patchSettings((d) => { d.enableSqlSupport = ($event.target as HTMLInputElement).checked })"
              />
            </label>
          </template>

          <template v-else-if="activeCategory === 'autosave'">
            <label class="wc-row">
              <span>自動保存を有効化</span>
              <input
                type="checkbox"
                :checked="settings.autoSaveEnabled"
                @change="patchSettings((d) => { d.autoSaveEnabled = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>自動保存の待機時間 (ms)</span>
              <input
                type="number"
                min="200"
                max="5000"
                step="100"
                :value="settings.autoSaveDelayMs"
                @input="patchSettings((d) => { d.autoSaveDelayMs = Number(($event.target as HTMLInputElement).value) || 600 })"
              />
            </label>
            <label class="wc-row">
              <span>localStorage へ同時退避</span>
              <input
                type="checkbox"
                :checked="settings.saveToLocalStorage"
                @change="patchSettings((d) => { d.saveToLocalStorage = ($event.target as HTMLInputElement).checked })"
              />
            </label>
          </template>

          <template v-else-if="activeCategory === 'mysql'">
            <label class="wc-row">
              <span>MySQL 自動保存を有効化</span>
              <input
                type="checkbox"
                :checked="settings.mysql.enabled"
                @change="patchSettings((d) => { d.mysql.enabled = ($event.target as HTMLInputElement).checked })"
              />
            </label>
            <label class="wc-row">
              <span>API エンドポイント URL</span>
              <input
                type="text"
                :value="settings.mysql.endpointUrl"
                @input="patchSettings((d) => { d.mysql.endpointUrl = ($event.target as HTMLInputElement).value })"
              />
            </label>
            <label class="wc-row">
              <span>ワークスペースキー</span>
              <input
                type="text"
                :value="settings.mysql.workspaceKey"
                @input="patchSettings((d) => { d.mysql.workspaceKey = ($event.target as HTMLInputElement).value })"
              />
            </label>
            <div class="wc-row">
              <span>エンドポイント疎通確認</span>
              <button type="button" class="wc-btn" :disabled="isTestingApi" @click="testMySqlEndpoint">
                {{ isTestingApi ? '確認中...' : '接続テスト' }}
              </button>
            </div>
          </template>

          <template v-else>
            <label class="wc-row">
              <span>PWA 表示モード</span>
              <select
                :value="settings.pwaDisplayMode"
                @change="patchSettings((d) => { d.pwaDisplayMode = ($event.target as HTMLSelectElement).value as EditorSettings['pwaDisplayMode'] })"
              >
                <option value="auto">自動（WCO 優先）</option>
                <option value="window-controls-overlay">Window Controls Overlay</option>
                <option value="standalone">Standalone</option>
              </select>
            </label>
            <label class="wc-row">
              <span>WCO タイトルバー余白を確保</span>
              <input
                type="checkbox"
                :checked="settings.enableWcoTitlebar"
                @change="patchSettings((d) => { d.enableWcoTitlebar = ($event.target as HTMLInputElement).checked })"
              />
            </label>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.wc-modal-backdrop { position: fixed; inset: 0; z-index: 50; background: rgba(2, 6, 23, 0.72); display: grid; place-items: center; padding: 14px; }
.wc-modal { width: 100%; max-width: 780px; max-height: 86vh; display: flex; flex-direction: column; background: #141d2e; border: 1px solid #334155; border-radius: 12px; overflow: hidden; color: #f8fafc; }
.wc-modal-head { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #0f172a; border-bottom: 1px solid #263042; }
.wc-head-left { display: flex; align-items: center; gap: 8px; }
.wc-pill { background: #2563eb; color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 5px; }
.wc-x-btn { border: none; background: transparent; color: #cbd5e1; font-size: 18px; cursor: pointer; }
.wc-modal-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 220px 1fr; }
.wc-cat-pane { background: #111827; border-right: 1px solid #263042; padding: 8px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; }
.wc-search { padding: 6px 8px; border-radius: 6px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 12px; }
.wc-cat-btn { text-align: left; padding: 8px 10px; border: none; border-radius: 8px; background: transparent; color: #cbd5e1; cursor: pointer; display: grid; gap: 2px; }
.wc-cat-btn.is-active { background: #1d4ed8; color: #fff; }
.wc-cat-title { font-size: 13px; font-weight: 600; }
.wc-cat-sub { font-size: 11px; color: #94a3b8; }
.wc-cat-btn.is-active .wc-cat-sub { color: #dbeafe; }
.wc-detail-pane { padding: 14px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.wc-detail-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.wc-detail-top h4 { margin: 0; font-size: 15px; }
.wc-detail-top p { margin: 3px 0 0; font-size: 12px; color: #94a3b8; }
.wc-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 8px; background: #182235; border: 1px solid #263042; font-size: 13px; }
.wc-row input[type="text"], .wc-row input[type="number"], .wc-row select { padding: 5px 8px; border-radius: 6px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; font-size: 12px; }
.wc-btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
.wc-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #3b4f75; background: #25334d; color: #f8fafc; font-size: 12px; cursor: pointer; }
.wc-btn-danger { padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(248, 113, 113, 0.45); background: transparent; color: #fca5a5; font-size: 12px; cursor: pointer; }
.wc-hidden { display: none; }
@media (max-width: 640px) { .wc-modal-body { grid-template-columns: 1fr; } }
</style>
