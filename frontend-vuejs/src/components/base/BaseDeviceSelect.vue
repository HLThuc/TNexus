<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

export type DeviceOption = { id: string; name: string }

const props = withDefaults(
  defineProps<{
    modelValue: string
    devices: DeviceOption[]
    placeholder?: string
    ariaLabel?: string
  }>(),
  { placeholder: 'Select a device', ariaLabel: 'Device' },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLElement | null>(null)
const query = ref(props.modelValue)
const isOpen = ref(false)
const isSearching = ref(false)
const activeIndex = ref(0)
const listId = `device-options-${useId()}`
const filteredDevices = computed(() => {
  if (!isSearching.value || !query.value.trim()) return props.devices
  const search = query.value.trim().toLocaleLowerCase()
  return props.devices.filter(
    (device) =>
      device.name.toLocaleLowerCase().includes(search) ||
      device.id.toLocaleLowerCase().includes(search),
  )
})

watch(
  () => props.modelValue,
  (value) => {
    if (!isSearching.value) query.value = value
  },
)

function openDropdown(): void {
  query.value = props.modelValue
  isSearching.value = false
  activeIndex.value = 0
  isOpen.value = true
}

function handleInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  query.value = value
  isSearching.value = true
  activeIndex.value = 0
  isOpen.value = true
  emit('update:modelValue', value)
}

function chooseDevice(device: DeviceOption): void {
  query.value = device.id
  isSearching.value = false
  isOpen.value = false
  emit('update:modelValue', device.id)
}

function closeDropdown(): void {
  isOpen.value = false
  isSearching.value = false
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    closeDropdown()
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!isOpen.value) openDropdown()
    else activeIndex.value = Math.min(activeIndex.value + 1, filteredDevices.value.length - 1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, 0)
    return
  }
  if (event.key === 'Enter' && isOpen.value) {
    const activeDevice = filteredDevices.value[activeIndex.value]
    if (activeDevice) {
      event.preventDefault()
      chooseDevice(activeDevice)
    }
  }
}

function closeOnOutsideClick(event: MouseEvent): void {
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) {
    closeDropdown()
  }
}

onMounted(() => document.addEventListener('click', closeOnOutsideClick))
onBeforeUnmount(() => document.removeEventListener('click', closeOnOutsideClick))
</script>

<template>
  <div ref="root" class="device-select-wrapper">
    <input
      class="device-select-input"
      type="text"
      :value="query"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="isOpen"
      :aria-controls="listId"
      @focus="openDropdown"
      @input="handleInput"
      @keydown="handleKeydown"
    />
    <div v-if="isOpen" :id="listId" class="device-select-options" role="listbox">
      <button
        v-for="(device, index) in filteredDevices"
        :key="device.id"
        class="device-select-option"
        :class="{
          'is-selected': modelValue === device.id,
          'is-active': activeIndex === index,
        }"
        type="button"
        role="option"
        :aria-selected="modelValue === device.id"
        @mouseenter="activeIndex = index"
        @mousedown.prevent="chooseDevice(device)"
      >
        <span class="device-option-name">{{ device.name || 'Unnamed device' }}</span>
        <span class="device-option-id">{{ device.id }}</span>
      </button>
      <p v-if="filteredDevices.length === 0" class="device-select-empty">
        No matching devices. You can keep the entered ID.
      </p>
    </div>
  </div>
</template>

<style scoped>
.device-select-wrapper {
  position: relative;
  width: 100%;
}
.device-select-wrapper::after {
  position: absolute;
  top: 50%;
  right: 12px;
  width: 16px;
  height: 16px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%23667085' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3E%3C/svg%3E");
  background-position: center;
  background-repeat: no-repeat;
  content: '';
  pointer-events: none;
  transform: translateY(-50%);
  transition: transform 0.15s ease;
}
.device-select-wrapper:has(.device-select-input[aria-expanded='true'])::after {
  transform: translateY(-50%) rotate(180deg);
}
.device-select-input {
  width: 100%;
  min-width: 0;
  height: 38px;
  box-sizing: border-box;
  padding: 0 36px 0 12px;
  border: 1px solid #dce1ea;
  border-radius: 9px;
  outline: 0;
  background: #fff;
  color: #344054;
  font-size: 12px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}
.device-select-input:hover {
  border-color: #b7bfd0;
}
.device-select-input:focus {
  border-color: #7772e8;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 14%);
}
.device-select-options {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 60;
  width: 100%;
  max-height: 240px;
  box-sizing: border-box;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid #e9eaf0;
  border-radius: 9px;
  background: #fff;
  box-shadow: 0 10px 25px rgb(16 24 40 / 10%);
}
.device-select-option {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  text-align: left;
}
.device-select-option:hover,
.device-select-option.is-active {
  background: #f4f5f8;
}
.device-select-option.is-selected {
  background: #f0effb;
}
.device-option-name {
  overflow: hidden;
  color: #344054;
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-option-id {
  overflow: hidden;
  color: #71809c;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-select-empty {
  margin: 0;
  padding: 10px;
  color: #71809c;
  font-size: 11px;
}
</style>
