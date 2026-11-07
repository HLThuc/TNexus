<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'

type WidgetType =
  | 'action'
  | 'single-press'
  | 'switch'
  | 'signal'
  | 'text-switch'
  | 'value'
  | 'send-value'
type WidgetDefinition = { type: WidgetType; label: string; description: string }
type DashboardWidget = { id: number; type: WidgetType; enabled: boolean; value: string }
type DashboardMode = 'preset' | 'custom'
type DashboardSnapshot = {
  mode: DashboardMode
  widgets: DashboardWidget[]
  customHtml: string
  nextWidgetId: number
}

const widgetLibrary: WidgetDefinition[] = [
  { type: 'action', label: 'Toggle Button', description: 'Toggle a device value' },
  {
    type: 'single-press',
    label: 'Single Press Button',
    description: 'Send a momentary action to a device',
  },
  { type: 'switch', label: 'Switch Button', description: 'Toggle a device attribute' },
  { type: 'signal', label: 'Signal LED', description: 'Show an attribute status' },
  { type: 'text-switch', label: 'Text Switch', description: 'Toggle with ON and OFF labels' },
  { type: 'value', label: 'Value', description: 'Display a telemetry value' },
  { type: 'send-value', label: 'Send Value', description: 'Send a value to a device' },
]

const widgets = ref<DashboardWidget[]>([])
const dashboardMode = ref<DashboardMode>('preset')
const editingMode = ref<DashboardMode | null>(null)
const previewMode = ref<DashboardMode>('preset')
const customHtml = ref('')
const isPreviewing = ref(false)
const nextWidgetId = ref(1)
const saveNotice = ref('')
const editorTextarea = ref<HTMLTextAreaElement | null>(null)
const editorGutter = ref<HTMLElement | null>(null)
const isCancelDialogOpen = ref(false)
const pressedWidgetId = ref<number | null>(null)
let editSnapshot: DashboardSnapshot | null = null
let pressFeedbackTimeout: ReturnType<typeof setTimeout> | undefined
const isEditing = computed(() => editingMode.value !== null)
const activeViewMode = computed(() =>
  isPreviewing.value ? previewMode.value : dashboardMode.value,
)
const editorLineNumbers = computed(() =>
  Array.from(
    { length: Math.max(32, customHtml.value.split('\n').length) },
    (_, index) => index + 1,
  ),
)
const sandboxedHtml = computed(
  () =>
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">${customHtml.value}`,
)

function pressWidget(widget: DashboardWidget): void {
  pressedWidgetId.value = widget.id
  if (pressFeedbackTimeout) clearTimeout(pressFeedbackTimeout)
  pressFeedbackTimeout = setTimeout(() => {
    pressedWidgetId.value = null
    pressFeedbackTimeout = undefined
  }, 900)
}

onUnmounted(() => {
  if (pressFeedbackTimeout) clearTimeout(pressFeedbackTimeout)
})

function addWidget(type: WidgetType): void {
  widgets.value.push({
    id: nextWidgetId.value++,
    type,
    enabled: false,
    value: '',
  })
}

function startDragging(event: DragEvent, type: WidgetType): void {
  if (editingMode.value !== 'preset') return
  event.dataTransfer?.setData('application/tnexus-widget', type)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function dropWidget(event: DragEvent): void {
  if (editingMode.value !== 'preset') return
  const type = event.dataTransfer?.getData('application/tnexus-widget') as WidgetType
  if (widgetLibrary.some((widget) => widget.type === type)) addWidget(type)
}

function saveDashboard(): void {
  if (editingMode.value) dashboardMode.value = editingMode.value
  editingMode.value = null
  isPreviewing.value = false
  editSnapshot = null
  saveNotice.value = `${dashboardMode.value === 'custom' ? 'Custom' : 'Preset'} dashboard saved in this session.`
}

function showDashboardPreview(): void {
  previewMode.value = editingMode.value ?? dashboardMode.value
  editingMode.value = null
  isPreviewing.value = true
  saveNotice.value = ''
}

function editDashboard(): void {
  if (!editSnapshot) {
    editSnapshot = {
      mode: dashboardMode.value,
      widgets: widgets.value.map((widget) => ({ ...widget })),
      customHtml: customHtml.value,
      nextWidgetId: nextWidgetId.value,
    }
  }
  editingMode.value = activeViewMode.value
  isPreviewing.value = false
  saveNotice.value = ''
}

function cancelDashboardEdit(): void {
  if (!editSnapshot) {
    isCancelDialogOpen.value = false
    editingMode.value = null
    isPreviewing.value = false
    return
  }

  dashboardMode.value = editSnapshot.mode
  widgets.value = editSnapshot.widgets.map((widget) => ({ ...widget }))
  customHtml.value = editSnapshot.customHtml
  nextWidgetId.value = editSnapshot.nextWidgetId
  editingMode.value = null
  isPreviewing.value = false
  previewMode.value = dashboardMode.value
  editSnapshot = null
  saveNotice.value = ''
  isCancelDialogOpen.value = false
}

function syncEditorGutter(event: Event): void {
  if (editorGutter.value) {
    editorGutter.value.scrollTop = (event.target as HTMLTextAreaElement).scrollTop
  }
}

function formatHtml(): void {
  const template = document.createElement('template')
  template.innerHTML = customHtml.value.trim()
  const voidElements = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ])

  function formatNode(node: Node, depth: number): string {
    const indent = '  '.repeat(depth)
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim()
      if (!text) return ''
      if (node.parentElement?.matches('script, style, pre, textarea'))
        return `${indent}${node.textContent?.trimEnd()}`
      return `${indent}${text}`
    }
    if (node.nodeType === Node.COMMENT_NODE) return `${indent}<!--${node.textContent ?? ''}-->`
    if (!(node instanceof Element)) return ''

    const attributes = Array.from(node.attributes)
      .map((attribute) => ` ${attribute.name}="${attribute.value.replaceAll('"', '&quot;')}"`)
      .join('')
    const openingTag = `<${node.tagName.toLowerCase()}${attributes}>`
    if (voidElements.has(node.tagName.toLowerCase())) return `${indent}${openingTag}`
    const children = Array.from(node.childNodes)
      .map((child) => formatNode(child, depth + 1))
      .filter(Boolean)
    if (!children.length) return `${indent}${openingTag}</${node.tagName.toLowerCase()}>`
    if (node.matches('script, style, pre, textarea')) {
      return `${indent}${openingTag}${node.textContent ?? ''}</${node.tagName.toLowerCase()}>`
    }
    return `${indent}${openingTag}\n${children.join('\n')}\n${indent}</${node.tagName.toLowerCase()}>`
  }

  customHtml.value = Array.from(template.content.childNodes)
    .map((node) => formatNode(node, 0))
    .filter(Boolean)
    .join('\n')
  editorTextarea.value?.focus()
}
</script>

<template>
  <aside
    v-if="isEditing"
    class="widget-library"
    :class="{ 'widget-library--disabled': editingMode === 'custom' }"
    aria-label="Widget library"
  >
    <RouterLink class="library-brand" to="/dashboard" aria-label="TNexus dashboard">
      <span class="brand-mark">T</span>
      <span>Nexus</span>
    </RouterLink>
    <div class="library-content">
      <h2>Widget Library</h2>
      <p class="library-hint">
        {{
          editingMode === 'custom'
            ? 'Widgets are unavailable in custom HTML mode.'
            : 'Drag a widget onto your dashboard, or select it to add.'
        }}
      </p>
      <div class="widget-palette">
        <button
          v-for="widget in widgetLibrary"
          :key="widget.type"
          class="palette-card"
          type="button"
          :draggable="editingMode === 'preset'"
          :disabled="editingMode === 'custom'"
          :aria-label="`Add ${widget.label}`"
          :title="widget.description"
          @click="editingMode === 'preset' && addWidget(widget.type)"
          @dragstart="startDragging($event, widget.type)"
        >
          <span
            class="palette-preview"
            :class="`palette-preview--${widget.type}`"
            aria-hidden="true"
          >
            <span v-if="widget.type === 'action'" class="sample-action"></span>
            <span v-else-if="widget.type === 'single-press'" class="sample-single-press"></span>
            <span v-else-if="widget.type === 'switch'" class="sample-switch"><i></i></span>
            <span v-else-if="widget.type === 'signal'" class="sample-led"></span>
            <span v-else-if="widget.type === 'text-switch'" class="sample-text-switch"
              ><i>ON</i><i>OFF</i></span
            >
            <span v-else-if="widget.type === 'value'" class="sample-value">value from device</span>
            <span v-else class="sample-send-value">send value to device</span>
          </span>
          <span class="palette-label">{{ widget.label }}</span>
        </button>
      </div>
    </div>
  </aside>

  <section class="dashboard-page" aria-labelledby="dashboard-overview-title">
    <header class="dashboard-overview">
      <div class="overview-copy">
        <h2 id="dashboard-overview-title">System Overview</h2>
        <p>Monitor live device metrics, telemetry, and system actions.</p>
      </div>
      <div v-if="isEditing" class="dashboard-actions">
        <button class="button button--primary" type="button" @click="saveDashboard">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 3.5h10l2 2v11H4z" />
            <path d="M7 3.5v5h6v-5M7 16v-4h6v4" />
          </svg>
          Save
        </button>
        <button
          class="button"
          type="button"
          @click="editingMode = editingMode === 'preset' ? 'custom' : 'preset'"
        >
          {{ editingMode === 'custom' ? 'Preset' : 'Custom' }}
        </button>
        <button class="button button--muted" type="button" @click="showDashboardPreview">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z" />
            <circle cx="10" cy="10" r="2" />
          </svg>
          Preview
        </button>
        <button class="button button--cancel" type="button" @click="isCancelDialogOpen = true">
          Cancel
        </button>
      </div>
      <div v-else class="dashboard-actions">
        <span v-if="saveNotice" class="save-notice" role="status">{{ saveNotice }}</span>
        <button v-if="isPreviewing" class="button" type="button" @click="editDashboard">
          Edit
        </button>
        <button v-else class="button" type="button" @click="editDashboard">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M11.5 4.5H5.25A1.25 1.25 0 0 0 4 5.75v9A1.25 1.25 0 0 0 5.25 16h9a1.25 1.25 0 0 0 1.25-1.25V8.5"
            />
            <path d="m9 11 1.25-.25 5.8-5.8a1.06 1.06 0 0 0-1.5-1.5l-5.8 5.8L8.5 10.5 9 11Z" />
          </svg>
          Edit
        </button>
      </div>
    </header>

    <div
      class="dashboard-canvas"
      :class="{
        'dashboard-canvas--editing': isEditing,
        'dashboard-canvas--empty':
          widgets.length === 0 && editingMode !== 'custom' && activeViewMode !== 'custom',
        'dashboard-canvas--custom-editor': editingMode === 'custom',
      }"
      @dragover.prevent
      @drop.prevent="isEditing && dropWidget($event)"
    >
      <div v-if="editingMode === 'custom'" class="custom-editor">
        <div class="editor-toolbar">
          <span class="editor-language"><span aria-hidden="true">5</span> HTML Template</span>
          <div class="editor-tools">
            <button type="button" @click="formatHtml">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="m11.5 2.5 1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2ZM5 11l.8 2.2L8 14l-2.2.8L5 17l-.8-2.2L2 14l2.2-.8L5 11ZM16 12l.7 1.8 1.8.7-1.8.7L16 17l-.7-1.8-1.8-.7 1.8-.7L16 12Z"
                />
              </svg>
              Format
            </button>
            <button type="button" @click="customHtml = ''">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 5h12M8 5V3.5h4V5m2 0-.7 11H6.7L6 5m2.5 3v5m3-5v5" />
              </svg>
              Clear
            </button>
          </div>
        </div>
        <div class="code-editor">
          <div ref="editorGutter" class="editor-gutter" aria-hidden="true">
            <span v-for="line in editorLineNumbers" :key="line">{{ line }}</span>
          </div>
          <textarea
            ref="editorTextarea"
            v-model="customHtml"
            class="html-editor-input"
            aria-label="HTML template editor"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            wrap="off"
            @scroll="syncEditorGutter"
          ></textarea>
        </div>
        <footer class="editor-status"><span></span>Live Compiler Ready</footer>
      </div>

      <iframe
        v-else-if="!isEditing && activeViewMode === 'custom'"
        class="custom-dashboard-preview"
        :srcdoc="sandboxedHtml"
        sandbox="allow-scripts"
        title="Custom dashboard preview"
      ></iframe>

      <div
        v-else-if="widgets.length === 0"
        class="empty-state"
        :class="{ 'empty-state--editing': isEditing }"
      >
        <span class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="4" width="6" height="6" rx="1.5" />
            <rect x="14" y="4" width="6" height="6" rx="1.5" />
            <rect x="4" y="14" width="6" height="6" rx="1.5" />
            <rect x="14" y="14" width="6" height="6" rx="1.5" />
          </svg>
        </span>
        <h3>
          {{ isEditing ? 'Drop widgets to build your dashboard' : 'Custom Widgets Grid Area' }}
        </h3>
        <p>
          {{
            isEditing
              ? 'Choose a widget from the library or drag it here. You can rearrange your dashboard later.'
              : 'Use the Edit button on the top right to customize grid layouts, add telemetries, or import/export dashboard configurations.'
          }}
        </p>
      </div>

      <div v-else class="dashboard-widget-grid">
        <article v-for="(widget, index) in widgets" :key="widget.id" class="dashboard-widget">
          <header class="widget-heading">
            <div>
              <span class="widget-number">WIDGET {{ String(index + 1).padStart(2, '0') }}</span>
              <h3>{{ widgetLibrary.find((item) => item.type === widget.type)?.label }}</h3>
            </div>
            <button
              v-if="isEditing"
              class="remove-widget"
              type="button"
              :aria-label="`Remove ${widgetLibrary.find((item) => item.type === widget.type)?.label}`"
              @click="widgets = widgets.filter((item) => item.id !== widget.id)"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
            </button>
          </header>
          <div class="widget-body">
            <button
              v-if="widget.type === 'action'"
              class="widget-action"
              type="button"
              @click="widget.enabled = !widget.enabled"
            >
              {{ widget.enabled ? 'Action sent' : 'Run action' }}
            </button>
            <button
              v-else-if="widget.type === 'single-press'"
              class="widget-single-press"
              :class="{ 'widget-single-press--sent': pressedWidgetId === widget.id }"
              type="button"
              :aria-label="pressedWidgetId === widget.id ? 'Action sent' : 'Press to send action'"
              @click="pressWidget(widget)"
            >
              <span class="single-press-disc" aria-hidden="true"></span>
              <span>{{ pressedWidgetId === widget.id ? 'Sent' : 'Press' }}</span>
            </button>
            <button
              v-else-if="widget.type === 'switch'"
              class="widget-switch"
              :class="{ 'widget-switch--on': widget.enabled }"
              type="button"
              :aria-pressed="widget.enabled"
              @click="widget.enabled = !widget.enabled"
            >
              <span></span>{{ widget.enabled ? 'On' : 'Off' }}
            </button>
            <div v-else-if="widget.type === 'signal'" class="widget-signal">
              <span :class="{ 'widget-signal--on': widget.enabled }"></span
              >{{ widget.enabled ? 'Active' : 'Inactive' }}
            </div>
            <button
              v-else-if="widget.type === 'text-switch'"
              class="widget-text-switch"
              type="button"
              @click="widget.enabled = !widget.enabled"
            >
              <span :class="{ 'is-selected': widget.enabled }">ON</span
              ><span :class="{ 'is-selected': !widget.enabled }">OFF</span>
            </button>
            <div v-else-if="widget.type === 'value'" class="widget-reading">
              <span>Temperature</span><strong>22.4 <small>°C</small></strong
              ><span class="reading-caption">Latest device value</span>
            </div>
            <form v-else class="widget-send" @submit.prevent="widget.enabled = true">
              <label :for="`widget-value-${widget.id}`">Value to send</label>
              <div>
                <input
                  :id="`widget-value-${widget.id}`"
                  v-model="widget.value"
                  placeholder="Enter a value"
                /><button type="submit">{{ widget.enabled ? 'Sent' : 'Send' }}</button>
              </div>
            </form>
          </div>
        </article>
      </div>
    </div>

    <div v-if="isCancelDialogOpen" class="dialog-backdrop" @click.self="isCancelDialogOpen = false">
      <section
        class="cancel-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-dialog-title"
        aria-describedby="cancel-dialog-description"
      >
        <span class="dialog-icon" aria-hidden="true">!</span>
        <h2 id="cancel-dialog-title">Discard dashboard changes?</h2>
        <p id="cancel-dialog-description">
          Your unsaved {{ editingMode === 'custom' ? 'custom HTML' : 'preset layout' }} changes will
          be lost.
        </p>
        <div class="dialog-actions">
          <button class="button" type="button" @click="isCancelDialogOpen = false">
            Keep editing
          </button>
          <button class="button button--discard" type="button" @click="cancelDashboardEdit">
            Discard changes
          </button>
        </div>
      </section>
    </div>
  </section>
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
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.15s ease;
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
  width: 44px;
  min-width: 44px;
  align-items: center;
  justify-content: center;
}
.sample-action {
  width: 33px;
  height: 32px;
  border-radius: 9px;
  background: #059669;
  box-shadow: 0 2px 4px rgb(5 150 105 / 20%);
}
.sample-single-press {
  width: 34px;
  height: 34px;
  border: 5px solid #e5e7eb;
  border-radius: 50%;
  background: #059669;
  box-shadow: 0 1px 4px rgb(5 150 105 / 24%);
}
.sample-switch {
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
.sample-switch i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
}
.sample-led {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #10b981;
  box-shadow:
    0 0 0 4px #d1fae5,
    0 1px 5px rgb(5 150 105 / 25%);
}
.sample-text-switch {
  display: flex;
  overflow: hidden;
  border: 1px solid #d5dbe5;
  border-radius: 5px;
  color: #059669;
  font-size: 9px;
  font-style: normal;
  font-weight: 700;
}
.sample-text-switch i {
  padding: 6px 5px;
  font-style: normal;
}
.sample-text-switch i:last-child {
  background: #10b981;
  color: #fff;
}
.palette-preview--value,
.palette-preview--send-value {
  width: 100%;
  min-height: 58px;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 8px;
  border: 1px solid #bbf7d0;
  border-radius: 4px;
  background: #f0fdf4;
  color: #10b981;
  font-size: 10px;
}
.palette-preview--send-value {
  border-color: #67e8f9;
  background: #fff;
  color: #06b6d4;
}
.palette-card:has(.palette-preview--value),
.palette-card:has(.palette-preview--send-value) {
  min-height: 90px;
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  padding: 8px 12px;
}
.palette-card:has(.palette-preview--value) .palette-label,
.palette-card:has(.palette-preview--send-value) .palette-label {
  align-self: center;
}
.widget-library--disabled .library-content {
  color: #a7afbd;
}
.widget-library--disabled .library-hint,
.widget-library--disabled .library-content h2 {
  color: #b6bdc9;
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
.dashboard-page {
  display: flex;
  min-height: calc(100vh - 88px);
  flex-direction: column;
}
.dashboard-overview {
  display: flex;
  min-height: 100px;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px 18px 22px;
  background: #f7f8ff;
}
.dashboard-overview h2 {
  margin: 0 0 3px;
  color: #171d31;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
}
.dashboard-overview p {
  margin: 0;
  color: #71809c;
  font-size: 12px;
}
.dashboard-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 10px;
}
.button {
  display: inline-flex;
  min-width: 88px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}
.button:hover:not(:disabled) {
  border-color: #c7c9ed;
  color: #4f46c7;
}
.button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.button--primary {
  border-color: #4f46e5;
  background: #4f46e5;
  color: #fff;
}
.button--primary:hover:not(:disabled) {
  border-color: #4338ca;
  background: #4338ca;
  color: #fff;
}
.button--muted {
  color: #94a3b8;
}
.button--cancel {
  border-color: #f0d7d5;
  color: #b42318;
}
.button--cancel:hover:not(:disabled) {
  border-color: #e7aaa5;
  background: #fff7f6;
  color: #b42318;
}
.save-notice {
  color: #13865e;
  font-size: 11px;
}
.dashboard-canvas {
  position: relative;
  display: flex;
  min-height: 420px;
  flex: 1;
  padding: 30px 22px;
  background: #fff;
}
.dashboard-canvas--editing {
  outline: 2px dashed transparent;
  outline-offset: -10px;
  transition: outline-color 0.15s ease;
}
.dashboard-canvas--editing:focus-within,
.dashboard-canvas--editing:hover {
  outline-color: #e4e3fa;
}
.dashboard-canvas--empty {
  align-items: center;
  justify-content: center;
}
.dashboard-canvas--custom-editor {
  min-height: 420px;
  overflow: hidden;
  padding: 0;
}
.custom-editor {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #252e40;
  border-radius: 14px;
  background: #0f172a;
  color: #d7deeb;
}
.editor-toolbar {
  display: flex;
  min-height: 49px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid #344054;
}
.editor-language {
  display: inline-flex;
  min-height: 28px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 8px;
  background: #5b55e7;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
}
.editor-language > span {
  color: #ffd166;
  font-size: 13px;
  font-weight: 800;
}
.editor-tools {
  display: flex;
  align-items: center;
  gap: 18px;
}
.editor-tools button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: #95a1b5;
  cursor: pointer;
  font-size: 11px;
}
.editor-tools button:hover {
  color: #fff;
}
.editor-tools svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.code-editor {
  display: grid;
  min-height: 0;
  flex: 1;
  grid-template-columns: 48px minmax(0, 1fr);
  overflow: hidden;
}
.editor-gutter {
  overflow: hidden;
  padding: 14px 10px 14px 0;
  border-right: 1px solid rgb(71 85 105 / 18%);
  color: #526179;
  text-align: right;
  user-select: none;
}
.editor-gutter span {
  display: block;
  height: 28px;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
  font-size: 12px;
  line-height: 28px;
}
.html-editor-input {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: auto;
  padding: 14px 16px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #d7deeb;
  caret-color: #a5b4fc;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
  font-size: 12px;
  line-height: 28px;
  resize: none;
  tab-size: 2;
  white-space: pre;
}
.html-editor-input::placeholder {
  color: #59677e;
}
.html-editor-input:focus-visible {
  outline: 0;
}
.editor-status {
  display: flex;
  min-height: 28px;
  align-items: center;
  gap: 8px;
  padding: 0 15px;
  border-top: 1px solid #252e40;
  color: #8d9ab0;
  font-size: 10px;
}
.editor-status span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 3px rgb(16 185 129 / 12%);
}
.custom-dashboard-preview {
  display: block;
  width: 100%;
  min-height: 420px;
  flex: 1;
  border: 0;
  background: #fff;
}
.empty-state {
  display: flex;
  width: min(100%, 390px);
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 9px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
.empty-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.empty-state h3 {
  max-width: 250px;
  margin: 0 0 7px;
  color: #253047;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}
.empty-state p {
  max-width: 390px;
  margin: 0;
  color: #71809c;
  font-size: 12px;
  line-height: 1.5;
}
.empty-state--editing .empty-icon {
  border-style: dashed;
  background: #fbfbff;
}
.dashboard-widget-grid {
  display: grid;
  width: 100%;
  align-content: start;
  grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
  gap: 18px;
}
.dashboard-widget {
  min-width: 0;
  overflow: hidden;
  border: 1px solid #e7e9f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 4%);
}
.widget-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 15px 16px 12px;
  border-bottom: 1px solid #f0f1f5;
}
.widget-number {
  color: #9299a8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.65px;
}
.widget-heading h3 {
  margin: 4px 0 0;
  color: #273248;
  font-size: 14px;
}
.remove-widget {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #98a1b1;
  cursor: pointer;
}
.remove-widget:hover {
  background: #fff1f0;
  color: #c2413b;
}
.remove-widget svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
}
.widget-body {
  display: grid;
  min-height: 108px;
  place-items: center;
  padding: 17px;
}
.widget-action {
  min-width: 128px;
  padding: 10px 16px;
  border: 0;
  border-radius: 8px;
  background: #059669;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}
.widget-action:hover {
  background: #047857;
}
.widget-single-press {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 3px 8px;
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
}
.single-press-disc {
  width: 58px;
  height: 58px;
  border: 7px solid #e5e7eb;
  border-radius: 50%;
  background: #10b981;
  box-shadow:
    inset 0 1px 2px rgb(255 255 255 / 28%),
    0 3px 7px rgb(5 150 105 / 22%);
  transition:
    transform 0.12s ease,
    background-color 0.12s ease,
    box-shadow 0.12s ease;
}
.widget-single-press:hover .single-press-disc {
  background: #059669;
  box-shadow:
    inset 0 1px 2px rgb(255 255 255 / 20%),
    0 4px 10px rgb(5 150 105 / 30%);
}
.widget-single-press:active .single-press-disc,
.widget-single-press--sent .single-press-disc {
  transform: scale(0.94);
  background: #047857;
  box-shadow: inset 0 2px 5px rgb(15 23 42 / 18%);
}
.widget-single-press:focus-visible {
  border-radius: 8px;
  outline: 2px solid #4f46e5;
  outline-offset: 3px;
}
.widget-switch {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 12px;
}
.widget-switch span {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 15px;
  background: #cbd5e1;
  transition: background 0.15s;
}
.widget-switch span::after {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
  content: '';
  transition: transform 0.15s;
}
.widget-switch--on span {
  background: #10b981;
}
.widget-switch--on span::after {
  transform: translateX(18px);
}
.widget-signal {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #64748b;
  font-size: 12px;
}
.widget-signal > span {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #cbd5e1;
}
.widget-signal > .widget-signal--on {
  background: #10b981;
  box-shadow: 0 0 0 4px #d1fae5;
}
.widget-text-switch {
  display: flex;
  overflow: hidden;
  padding: 0;
  border: 1px solid #d5dbe5;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
}
.widget-text-switch span {
  padding: 8px 12px;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
}
.widget-text-switch span.is-selected {
  background: #10b981;
  color: #fff;
}
.widget-reading {
  display: grid;
  justify-items: center;
  color: #71809c;
  font-size: 11px;
}
.widget-reading strong {
  margin: 5px 0;
  color: #1e293b;
  font-size: 26px;
}
.widget-reading small {
  font-size: 14px;
  font-weight: 500;
}
.reading-caption {
  color: #a0a8b7;
  font-size: 10px;
}
.widget-send {
  width: 100%;
  max-width: 250px;
}
.widget-send label {
  display: block;
  margin-bottom: 6px;
  color: #64748b;
  font-size: 11px;
}
.widget-send > div {
  display: flex;
  gap: 7px;
}
.widget-send input {
  min-width: 0;
  flex: 1;
  padding: 8px 10px;
  border: 1px solid #dbe1ea;
  border-radius: 6px;
  font-size: 11px;
}
.widget-send button {
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: #4f46e5;
  color: white;
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
}
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(15 23 42 / 42%);
  backdrop-filter: blur(2px);
}
.cancel-dialog {
  width: min(100%, 410px);
  padding: 26px;
  border: 1px solid #e8eaf0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(15 23 42 / 22%);
}
.dialog-icon {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 11px;
  background: #fff1f0;
  color: #c2413b;
  font-size: 19px;
  font-weight: 700;
}
.cancel-dialog h2 {
  margin: 18px 0 8px;
  color: #202a3b;
  font-size: 18px;
  letter-spacing: -0.25px;
}
.cancel-dialog p {
  margin: 0;
  color: #707b8e;
  font-size: 13px;
  line-height: 1.55;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 24px;
}
.dialog-actions .button {
  min-width: 0;
}
.button--discard {
  border-color: #c2413b;
  background: #c2413b;
  color: #fff;
}
.button--discard:hover:not(:disabled) {
  border-color: #a8322d;
  background: #a8322d;
  color: #fff;
}
@media (max-width: 760px) {
  .widget-library {
    width: 240px;
  }
  .dashboard-page {
    min-height: calc(100vh - 72px);
  }
  .dashboard-overview {
    min-height: 94px;
    padding-right: 16px;
    padding-left: 18px;
  }
  .dashboard-overview h2 {
    font-size: 20px;
  }
  .dashboard-actions {
    gap: 6px;
  }
  .button {
    min-width: auto;
    padding: 0 9px;
  }
  .save-notice {
    display: none;
  }
}
@media (max-width: 520px) {
  .dashboard-overview {
    align-items: flex-start;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    padding: 16px;
  }
  .dashboard-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .dashboard-canvas {
    padding: 22px 16px;
  }
  .dashboard-canvas--custom-editor {
    padding: 0;
  }
  .dashboard-widget-grid {
    grid-template-columns: 1fr;
  }
  .editor-toolbar {
    gap: 8px;
    padding-right: 8px;
    padding-left: 8px;
  }
  .editor-language {
    gap: 5px;
    padding-right: 8px;
    padding-left: 8px;
    font-size: 10px;
  }
  .editor-tools {
    gap: 8px;
  }
  .editor-tools button {
    gap: 3px;
    font-size: 10px;
  }
}
</style>
