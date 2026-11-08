<script setup lang="ts">
import { onMounted, onUnmounted, ref, type CSSProperties } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    labelledBy?: string
    panelClass?: string
    backdropClass?: string
    panelStyle?: CSSProperties
    lockBodyScroll?: boolean
  }>(),
  { lockBodyScroll: true },
)
const emit = defineEmits<{ close: [] }>()
const dialogElement = ref<HTMLElement | null>(null)
let previousBodyOverflow = ''

function closeOnEscape(): void {
  emit('close')
}

onMounted(() => {
  if (props.lockBodyScroll) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  dialogElement.value?.focus()
})

onUnmounted(() => {
  if (props.lockBodyScroll) document.body.style.overflow = previousBodyOverflow
})
</script>

<template>
  <Teleport to="body">
    <div
      class="dialog-backdrop"
      :class="backdropClass"
      @click.self="emit('close')"
      @keydown.esc.stop.prevent="closeOnEscape"
    >
      <section
        ref="dialogElement"
        class="base-modal"
        :class="panelClass"
        :style="panelStyle"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        :aria-labelledby="labelledBy"
        tabindex="-1"
      >
        <slot />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  overflow-y: auto;
  padding: 20px;
  background: rgb(24 31 48 / 38%);
}
.base-modal {
  width: min(100%, 560px);
  max-height: min(90vh, 760px);
  overflow: visible;
  border: 1px solid #e9eaf0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(16 24 40 / 22%);
  outline: none;
}
</style>
