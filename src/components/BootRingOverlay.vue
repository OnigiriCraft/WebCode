<script setup lang="ts">
interface Props {
  visible: boolean
  brandName?: string
  tagline?: string
  cycleDurationMs?: number
  showSteps?: boolean
}

withDefaults(defineProps<Props>(), {
  brandName: 'WebCode',
  tagline: 'HTML/CSS/JS · Vue 3 + TS · Node.js/npm · SQL',
  cycleDurationMs: 2200,
  showSteps: true
})
</script>

<template>
  <div
    v-if="visible"
    class="wc-boot-overlay"
    :style="{ '--ring-ms': `${cycleDurationMs}ms` }"
    role="status"
    aria-live="polite"
    aria-label="WebCode 起動中"
  >
    <div class="wc-boot-center">
      <img src="/images/webcode-logo.svg" alt="WebCode Logo" class="wc-boot-logo" />
      <div class="wc-boot-titles">
        <h1>{{ brandName }}</h1>
        <p>{{ tagline }}</p>
      </div>
      <svg class="wc-ring" viewBox="0 0 56 56" width="44" height="44" aria-hidden="true">
        <circle class="wc-ring-track" cx="28" cy="28" r="22" fill="none" stroke-width="4.5" />
        <circle class="wc-ring-arc" cx="28" cy="28" r="22" fill="none" stroke-width="4.5" stroke-linecap="round" />
      </svg>
      <p v-if="showSteps" class="wc-boot-hint">エディターと保存システムを初期化中...</p>
    </div>
  </div>
</template>

<style scoped>
.wc-boot-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  background: #0f172a;
  color: #f8fafc;
}

.wc-boot-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;
  padding: 24px;
}

.wc-boot-logo {
  width: 64px;
  height: 64px;
  border-radius: 16px;
}

.wc-boot-titles h1 {
  margin: 0;
  font-size: 20px;
}

.wc-boot-titles p {
  margin: 4px 0 0;
  font-size: 12px;
  color: #94a3b8;
}

.wc-ring {
  margin-top: 8px;
  animation: wc-ring-spin var(--ring-ms, 2200ms) linear infinite;
}

.wc-ring-track {
  stroke: rgba(203, 213, 225, 0.35);
}

.wc-ring-arc {
  stroke: #38bdf8;
  stroke-dasharray: 28 139;
  animation: wc-ring-stretch var(--ring-ms, 2200ms) ease-in-out infinite;
}

.wc-boot-hint {
  margin: 0;
  font-size: 12px;
  color: #7dd3fc;
}

@keyframes wc-ring-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes wc-ring-stretch {
  0%,
  100% {
    stroke-dasharray: 22 139;
    stroke-dashoffset: 0;
  }
  50% {
    stroke-dasharray: 84 139;
    stroke-dashoffset: -28;
  }
}
</style>
