<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

export type SelectOption = { label: string; value: string }

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SelectOption[]
    placeholder?: string
    ariaLabel?: string
  }>(),
  { placeholder: 'Select an option', ariaLabel: undefined },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const isOpen = ref(false)
const root = ref<HTMLElement | null>(null)

function closeOnOutsideClick(event: MouseEvent): void {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) {
    isOpen.value = false
  }
}

function choose(value: string): void {
  emit('update:modelValue', value)
  isOpen.value = false
}

onMounted(() => document.addEventListener('click', closeOnOutsideClick))
onBeforeUnmount(() => document.removeEventListener('click', closeOnOutsideClick))
</script>

<template>
  <div ref="root" class="custom-select-wrapper">
    <button
      class="custom-select-trigger"
      :class="{ 'is-open': isOpen }"
      type="button"
      :aria-label="ariaLabel"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      {{ options.find((option) => option.value === modelValue)?.label || placeholder }}
    </button>
    <div v-if="isOpen" class="custom-select-options" role="listbox">
      <button
        v-for="option in options"
        :key="option.value"
        class="custom-select-option"
        :class="{ 'is-selected': modelValue === option.value }"
        type="button"
        role="option"
        :aria-selected="modelValue === option.value"
        @click="choose(option.value)"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.custom-select-wrapper {
  position: relative;
  width: 100%;
  cursor: pointer;
  user-select: none;
}
.custom-select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border: 1px solid #dce1ea;
  border-radius: 9px;
  background: #fff;
  color: #344054;
  cursor: pointer;
  font-size: 12px;
  text-align: left;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}
.custom-select-trigger::after {
  width: 16px;
  height: 16px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%23667085' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  content: '';
  transition: transform 0.15s ease;
}
.custom-select-trigger.is-open::after {
  transform: rotate(180deg);
}
.custom-select-wrapper:hover .custom-select-trigger {
  border-color: #b7bfd0;
}
.custom-select-trigger.is-open {
  border-color: #7772e8;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 14%);
}
.custom-select-options {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 50;
  width: 100%;
  max-height: 220px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid #e9eaf0;
  border-radius: 9px;
  background: #fff;
  box-shadow: 0 10px 25px rgb(16 24 40 / 10%);
}
.custom-select-option {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #344054;
  cursor: pointer;
  font-size: 12px;
  text-align: left;
  transition: background-color 0.1s;
}
.custom-select-option:hover {
  background: #f4f5f8;
}
.custom-select-option.is-selected {
  background: #f0effb;
  color: #5147d9;
  font-weight: 600;
}
</style>
