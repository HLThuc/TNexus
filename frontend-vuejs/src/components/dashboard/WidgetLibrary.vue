<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { WidgetDefinition, WidgetType } from '@/types/dashboard'

const props = defineProps<{ widgets: WidgetDefinition[]; disabled?: boolean }>()
const emit = defineEmits<{
  add: [type: WidgetType]
  dragStart: [event: DragEvent, type: WidgetType]
}>()
</script>

<template>
  <aside
    class="widget-library"
    :class="{ 'widget-library--disabled': props.disabled }"
    aria-label="Widget library"
  >
    <RouterLink class="library-brand" to="/dashboard" aria-label="TNexus dashboard">
      <span class="brand-mark">T</span><span>Nexus</span>
    </RouterLink>
    <div class="library-content">
      <h2>Widget Library</h2>
      <p class="library-hint">
        {{
          props.disabled
            ? 'Widgets are unavailable in custom HTML mode.'
            : 'Drag a widget onto your dashboard, or select it to add.'
        }}
      </p>
      <div class="widget-palette">
        <button
          v-for="item in widgets"
          :key="item.type"
          class="palette-card"
          type="button"
          :draggable="!props.disabled"
          :disabled="props.disabled"
          :title="item.description"
          @click="emit('add', item.type)"
          @dragstart="emit('dragStart', $event, item.type)"
        >
          <span
            class="palette-preview"
            :class="`palette-preview--${item.type.toLowerCase()}`"
            aria-hidden="true"
          >
            <span v-if="item.type === 'TOGGLE_BUTTON'" class="preview-toggle"></span>
            <span v-else-if="item.type === 'SINGLE_PRESS_BUTTON'" class="preview-press"></span>
            <span v-else-if="item.type === 'SWITCH_BUTTON'" class="preview-switch"><i></i></span>
            <span v-else-if="item.type === 'SIGNAL_LED'" class="preview-led"></span>
            <span v-else-if="item.type === 'TEXT_SWITCH'" class="preview-text-switch"
              ><i>ON</i><i>OFF</i></span
            >
            <span v-else-if="item.type === 'VALUE_TABLE'" class="preview-value-table">
              <i></i><i></i><b></b>
            </span>
            <span v-else class="preview-send-value"><i></i><b></b></span>
          </span>
          <span class="palette-label">{{ item.label }}</span>
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.widget-library {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 5;
  display: flex;
  width: 240px;
  flex-direction: column;
  border-right: 1px solid #e8e9ef;
  background: #fff;
}
.library-brand {
  display: flex;
  height: 88px;
  min-height: 88px;
  align-items: center;
  gap: 7px;
  padding: 0 24px;
  border-bottom: 1px solid #e8e9ef;
  color: #202233;
  font-size: 23px;
  font-weight: 500;
  letter-spacing: -0.5px;
}
.brand-mark {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: #4f46c7;
  color: #fff;
  font-size: 22px;
  font-weight: 600;
}
.library-content {
  min-height: 0;
  overflow: auto;
  padding: 25px 12px 20px 20px;
}
.library-content h2 {
  margin: 0 0 7px;
  color: #687386;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.55px;
  text-transform: uppercase;
}
.library-hint {
  margin: 0 8px 17px 0;
  color: #98a1b1;
  font-size: 11px;
  line-height: 1.45;
}
.widget-palette {
  display: grid;
  gap: 12px;
}
.palette-card {
  display: flex;
  min-height: 57px;
  align-items: center;
  gap: 12px;
  padding: 9px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 9px;
  background: #fff;
  color: #263144;
  cursor: grab;
  text-align: left;
  box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
  transition:
    border-color 0.15s,
    box-shadow 0.15s,
    transform 0.15s;
}
.palette-card:hover {
  transform: translateY(-1px);
  border-color: #c9c7f1;
  box-shadow: 0 5px 14px rgb(35 39 75 / 8%);
}
.palette-card:active {
  cursor: grabbing;
}
.palette-label {
  font-size: 13px;
  font-weight: 500;
}
.palette-preview {
  display: flex;
  width: 54px;
  min-width: 54px;
  height: 42px;
  align-items: center;
  justify-content: center;
}
.preview-toggle {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #059669;
}
.preview-press {
  width: 28px;
  height: 28px;
  border: 5px solid #d5d9de;
  border-radius: 50%;
  background: #059669;
}
.preview-switch {
  display: flex;
  width: 44px;
  height: 24px;
  align-items: center;
  justify-content: flex-end;
  padding: 3px;
  border: 1px solid #059669;
  border-radius: 20px;
  background: #10b981;
}
.preview-switch i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
}
.preview-led {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 4px #d1fae5;
}
.preview-text-switch {
  display: flex;
  overflow: hidden;
  border: 1px solid #d5dbe5;
  border-radius: 5px;
  color: #059669;
  font-size: 9px;
  font-weight: 700;
}
.preview-text-switch i {
  padding: 6px 5px;
  font-style: normal;
}
.preview-text-switch i:last-child {
  background: #10b981;
  color: #fff;
}
.preview-value-table {
  display: grid;
  width: 48px;
  height: 36px;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  overflow: hidden;
  border: 1px solid #a7f3d0;
  border-radius: 5px;
  background: #f0fdf8;
}
.preview-value-table i,
.preview-value-table b {
  display: block;
  margin: 4px;
  border-radius: 2px;
  background: #a7f3d0;
}
.preview-value-table i:nth-child(2) {
  background: #d1fae5;
}
.preview-value-table b {
  grid-column: 1 / -1;
  margin-top: 0;
  background: #34d399;
}
.preview-send-value {
  display: flex;
  width: 52px;
  height: 25px;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border: 1px solid #bae6fd;
  border-radius: 5px;
  background: #fff;
}
.preview-send-value i {
  height: 100%;
  flex: 1;
  border: 1px solid #dbeafe;
  border-radius: 3px;
  background: #f8fafc;
}
.preview-send-value b {
  width: 13px;
  height: 100%;
  border-radius: 3px;
  background: #06b6d4;
}
.widget-library--disabled .library-content h2,
.widget-library--disabled .library-hint {
  color: #b6bdc9;
}
.widget-library--disabled .library-content h2 {
  margin-bottom: 25px;
}
.widget-library--disabled .library-hint {
  display: none;
}
.widget-library--disabled .palette-card {
  opacity: 0.52;
  cursor: not-allowed;
}
.widget-library--disabled .palette-card:hover {
  transform: none;
  border-color: #e5e7eb;
  box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
}
@media (max-width: 760px) {
  .widget-library {
    inset: auto 0 calc(57px + env(safe-area-inset-bottom, 0px));
    z-index: 11;
    width: auto;
    height: 106px;
    border: 0;
    border-top: 1px solid #e2e8f0;
    background: rgb(255 255 255 / 96%);
    box-shadow: 0 -8px 24px rgb(15 23 42 / 7%);
    backdrop-filter: blur(12px);
  }
  .library-brand {
    display: none;
  }
  .library-content h2,
  .library-hint {
    display: none;
  }
  .library-content {
    display: flex;
    width: 100%;
    min-width: 0;
    flex: 1 1 auto;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 10px 12px;
    box-sizing: border-box;
    scrollbar-width: thin;
    scrollbar-color: #cbd5e1 transparent;
  }
  .widget-palette {
    display: flex;
    width: max-content;
    min-width: max-content;
    align-items: stretch;
    gap: 8px;
  }
  .palette-card {
    width: 132px;
    min-height: 82px;
    flex-direction: column;
    flex: 0 0 132px;
    justify-content: center;
    gap: 2px;
    padding: 4px 8px;
    cursor: pointer;
  }
  .palette-label {
    display: block;
    max-width: 100%;
    overflow: hidden;
    font-size: 10px;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .palette-preview {
    width: 42px;
    min-width: 42px;
    height: 42px;
  }
  .preview-value-table {
    width: 38px;
    height: 30px;
  }
  .preview-send-value {
    width: 40px;
    height: 22px;
  }
}
</style>
