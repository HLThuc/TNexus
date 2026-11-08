<script setup lang="ts">
import { computed, ref } from 'vue'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const editorTextarea = ref<HTMLTextAreaElement | null>(null)
const editorGutter = ref<HTMLElement | null>(null)
const editorLineNumbers = computed(() =>
  Array.from(
    { length: Math.max(32, props.modelValue.split('\n').length) },
    (_, index) => index + 1,
  ),
)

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
@media (max-width: 520px) {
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
