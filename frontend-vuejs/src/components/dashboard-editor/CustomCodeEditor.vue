<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const editorTextarea = ref<HTMLTextAreaElement | null>(null)
const editorGutter = ref<HTMLElement | null>(null)
const quickAccessOpen = ref(false)
const accessMode = ref<'get' | 'set'>('get')
const deviceId = ref('')
const scope = ref<'TELEMETRY' | 'CLIENT_ATTRIBUTE' | 'SERVER_ATTRIBUTE' | 'SHARED_ATTRIBUTE'>(
  'TELEMETRY',
)
const metricName = ref('')
const writeValue = ref('')
const savedCursor = ref(0)
const hasSavedCursor = ref(false)
const quickAccessError = ref('')
const editorLineNumbers = computed(() =>
  Array.from(
    { length: Math.max(32, props.modelValue.split('\n').length) },
    (_, index) => index + 1,
  ),
)
const snippet = computed(() => {
  const args = `${JSON.stringify(deviceId.value.trim())}, ${JSON.stringify(scope.value)}, ${JSON.stringify(metricName.value.trim())}`
  if (accessMode.value === 'get') {
    return `getData(${args})\n  .then((value) => {\n    console.log('Value:', value)\n  })\n  .catch((error) => console.error('Unable to get value:', error))`
  }

  let valueLiteral = JSON.stringify(writeValue.value)
  try {
    valueLiteral = JSON.stringify(JSON.parse(writeValue.value)) ?? 'null'
  } catch {
    // Treat input that is not valid JSON as a plain string.
  }
  return `setData(${args}, ${valueLiteral})\n  .then(() => console.log('Value updated'))\n  .catch((error) => console.error('Unable to set value:', error))`
})

function rememberCursor(): void {
  if (!editorTextarea.value) return
  savedCursor.value = editorTextarea.value.selectionStart
  hasSavedCursor.value = true
}

function selectAccessMode(mode: 'get' | 'set'): void {
  accessMode.value = mode
  quickAccessError.value = ''
}

async function insertSnippet(): Promise<void> {
  if (!deviceId.value.trim() || !metricName.value.trim()) {
    quickAccessError.value = 'Enter a device ID and metric name to build a snippet.'
    return
  }
  if (accessMode.value === 'set' && !writeValue.value.trim()) {
    quickAccessError.value = 'Enter the value you want to send.'
    return
  }
  if (accessMode.value === 'set' && scope.value === 'CLIENT_ATTRIBUTE') {
    quickAccessError.value =
      'Client attributes are read-only. Choose Server or Shared to write a value.'
    return
  }

  const current = props.modelValue
  const position = hasSavedCursor.value
    ? Math.min(savedCursor.value, current.length)
    : current.length
  const before = current.slice(0, position)
  const after = current.slice(position)
  const insertion = `${before && !before.endsWith('\n') ? '\n' : ''}${snippet.value}${after && !after.startsWith('\n') ? '\n' : ''}`
  const nextValue = `${before}${insertion}${after}`
  const nextCursor = before.length + insertion.length
  quickAccessError.value = ''
  emit('update:modelValue', nextValue)
  await nextTick()
  editorTextarea.value?.focus()
  editorTextarea.value?.setSelectionRange(nextCursor, nextCursor)
  savedCursor.value = nextCursor
  hasSavedCursor.value = true
}

function syncEditorGutter(event: Event): void {
  if (editorGutter.value) {
    editorGutter.value.scrollTop = (event.target as HTMLTextAreaElement).scrollTop
  }
}

function formatHtml(): void {
  const template = document.createElement('template')
  template.innerHTML = props.modelValue.trim()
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
      if (node.parentElement?.matches('script, style, pre, textarea')) {
        return `${indent}${node.textContent?.trimEnd()}`
      }
      return `${indent}${text}`
    }
    if (node.nodeType === Node.COMMENT_NODE) return `${indent}<!--${node.textContent ?? ''}-->`
    if (!(node instanceof Element)) return ''

    const attributes = Array.from(node.attributes)
      .map((attribute) => ` ${attribute.name}="${attribute.value.replaceAll('"', '&quot;')}"`)
      .join('')
    const tagName = node.tagName.toLowerCase()
    const openingTag = `<${tagName}${attributes}>`
    if (voidElements.has(tagName)) return `${indent}${openingTag}`
    const children = Array.from(node.childNodes)
      .map((child) => formatNode(child, depth + 1))
      .filter(Boolean)
    if (!children.length) return `${indent}${openingTag}</${tagName}>`
    if (node.matches('script, style, pre, textarea')) {
      return `${indent}${openingTag}${node.textContent ?? ''}</${tagName}>`
    }
    return `${indent}${openingTag}\n${children.join('\n')}\n${indent}</${tagName}>`
  }

  const formattedHtml = Array.from(template.content.childNodes)
    .map((node) => formatNode(node, 0))
    .filter(Boolean)
    .join('\n')
  emit('update:modelValue', formattedHtml)
  editorTextarea.value?.focus()
}

function clearHtml(): void {
  emit('update:modelValue', '')
  editorTextarea.value?.focus()
}
</script>

<template>
  <div class="custom-editor">
    <div class="editor-toolbar">
      <span class="editor-language"><span aria-hidden="true">5</span> HTML Template</span>
      <div class="editor-tools">
        <button
          class="quick-access-toggle"
          :class="{ 'quick-access-toggle--active': quickAccessOpen }"
          type="button"
          :aria-expanded="quickAccessOpen"
          @click="quickAccessOpen = !quickAccessOpen"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M10 2.5v3M10 14.5v3M2.5 10h3m9 0h3M4.7 4.7l2.1 2.1m6.4 6.4 2.1 2.1m0-10.6-2.1 2.1m-6.4 6.4-2.1 2.1"
            />
            <circle cx="10" cy="10" r="3" />
          </svg>
          Quick access
        </button>
        <button type="button" @click="formatHtml">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="m11.5 2.5 1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2ZM5 11l.8 2.2L8 14l-2.2.8L5 17l-.8-2.2L2 14l2.2-.8L5 11ZM16 12l.7 1.8 1.8.7-1.8.7L16 17l-.7-1.8-1.8-.7 1.8-.7L16 12Z"
            />
          </svg>
          Format
        </button>
        <button type="button" @click="clearHtml">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 5h12M8 5V3.5h4V5m2 0-.7 11H6.7L6 5m2.5 3v5m3-5v5" />
          </svg>
          Clear
        </button>
      </div>
    </div>
    <section
      v-if="quickAccessOpen"
      class="quick-access-panel"
      aria-label="Data access snippet builder"
    >
      <div class="quick-access-heading">
        <div>
          <strong>Data access</strong>
          <p>
            Build a ready-to-edit snippet. Your custom HTML and JavaScript editor stays
            unrestricted.
          </p>
        </div>
        <div class="access-mode" role="group" aria-label="Data operation">
          <button
            type="button"
            :class="{ 'is-active': accessMode === 'get' }"
            :aria-pressed="accessMode === 'get'"
            @click="selectAccessMode('get')"
          >
            Get value
          </button>
          <button
            type="button"
            :class="{ 'is-active': accessMode === 'set' }"
            :aria-pressed="accessMode === 'set'"
            @click="selectAccessMode('set')"
          >
            Set value
          </button>
        </div>
      </div>
      <div class="quick-access-fields">
        <label>
          Device ID
          <input v-model="deviceId" placeholder="e.g. 1" autocomplete="off" />
        </label>
        <label>
          Scope
          <select v-model="scope">
            <option value="TELEMETRY">Telemetry</option>
            <option value="CLIENT_ATTRIBUTE" :disabled="accessMode === 'set'">
              Client attribute
            </option>
            <option value="SERVER_ATTRIBUTE">Server attribute</option>
            <option value="SHARED_ATTRIBUTE">Shared attribute</option>
          </select>
        </label>
        <label>
          Metric name
          <input v-model="metricName" placeholder="e.g. temperature" autocomplete="off" />
        </label>
        <label v-if="accessMode === 'set'">
          Value <span class="field-hint">JSON or plain text</span>
          <input v-model="writeValue" placeholder="e.g. 25 or ON" autocomplete="off" />
        </label>
      </div>
      <div class="snippet-row">
        <pre class="snippet-preview"><code>{{ snippet }}</code></pre>
        <button class="insert-snippet" type="button" @click="insertSnippet">Insert snippet</button>
      </div>
      <p v-if="quickAccessError" class="quick-access-error" role="alert">{{ quickAccessError }}</p>
      <p v-else-if="accessMode === 'set' && scope === 'CLIENT_ATTRIBUTE'" class="quick-access-note">
        Client attributes are read-only. Choose Server or Shared to write a value.
      </p>
      <p v-else class="quick-access-note">
        The <code>getData()</code> and <code>setData()</code> helpers are also available in your
        custom scripts.
      </p>
    </section>
    <div class="code-editor">
      <div ref="editorGutter" class="editor-gutter" aria-hidden="true">
        <span v-for="line in editorLineNumbers" :key="line">{{ line }}</span>
      </div>
      <textarea
        ref="editorTextarea"
        :value="props.modelValue"
        class="html-editor-input"
        aria-label="HTML template editor"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        wrap="off"
        @click="rememberCursor"
        @keyup="rememberCursor"
        @select="rememberCursor"
        @blur="rememberCursor"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
        @scroll="syncEditorGutter"
      ></textarea>
    </div>
    <footer class="editor-status"><span></span>Live Compiler Ready</footer>
  </div>
</template>

<style scoped>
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
.editor-tools .quick-access-toggle {
  padding: 6px 9px;
  border: 1px solid #46536a;
  border-radius: 7px;
}
.editor-tools .quick-access-toggle--active {
  border-color: #7772f3;
  background: rgb(91 85 231 / 16%);
  color: #c7d2fe;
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
.quick-access-panel {
  padding: 14px 16px 12px;
  border-bottom: 1px solid #344054;
  background: #151f33;
}
.quick-access-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}
.quick-access-heading strong {
  color: #edf2ff;
  font-size: 12px;
}
.quick-access-heading p,
.quick-access-note,
.quick-access-error {
  margin: 4px 0 0;
  color: #94a3b8;
  font-size: 10px;
  line-height: 1.45;
}
.access-mode {
  display: inline-flex;
  flex-shrink: 0;
  gap: 3px;
  padding: 3px;
  border: 1px solid #344054;
  border-radius: 8px;
  background: #0f172a;
}
.access-mode button {
  padding: 5px 9px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  font-size: 10px;
}
.access-mode button.is-active {
  background: #5b55e7;
  color: #fff;
}
.quick-access-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(110px, 1fr));
  gap: 10px;
}
.quick-access-fields label {
  display: grid;
  gap: 5px;
  color: #b6c1d3;
  font-size: 10px;
  font-weight: 600;
}
.quick-access-fields input,
.quick-access-fields select {
  width: 100%;
  min-width: 0;
  height: 31px;
  padding: 0 9px;
  border: 1px solid #3b4960;
  border-radius: 6px;
  outline: 0;
  background: #0f172a;
  color: #e2e8f0;
  font: inherit;
  font-size: 10px;
}
.quick-access-fields input:focus,
.quick-access-fields select:focus {
  border-color: #7772f3;
}
.quick-access-fields input::placeholder {
  color: #64748b;
}
.field-hint {
  color: #7e8ba1;
  font-weight: 400;
}
.snippet-row {
  display: flex;
  align-items: stretch;
  gap: 10px;
  margin-top: 10px;
}
.snippet-preview {
  min-width: 0;
  max-height: 76px;
  flex: 1;
  overflow: auto;
  margin: 0;
  padding: 8px 10px;
  border: 1px solid #29364b;
  border-radius: 6px;
  background: #0f172a;
  color: #a7f3d0;
  font-size: 10px;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.insert-snippet {
  align-self: center;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid #5b55e7;
  border-radius: 7px;
  background: #5b55e7;
  color: #fff;
  cursor: pointer;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}
.insert-snippet:hover {
  background: #4f46d8;
}
.quick-access-note code {
  color: #c4b5fd;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
}
.quick-access-error {
  color: #fda4af;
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
@media (max-width: 520px) {
  .quick-access-heading {
    flex-direction: column;
    gap: 9px;
  }
  .quick-access-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .snippet-row {
    align-items: flex-start;
    flex-direction: column;
  }
  .insert-snippet {
    align-self: flex-end;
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
