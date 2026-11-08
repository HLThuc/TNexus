<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { UserProfile } from '@/types/user'

const props = withDefaults(
  defineProps<{
    users: UserProfile[]
    modelValue: string
    isLoading?: boolean
    error?: string
    currentUserId?: string
    disabled?: boolean
    label?: string
  }>(),
  { isLoading: false, error: '', currentUserId: '', disabled: false, label: 'Owner' },
)
const emit = defineEmits<{
  'update:modelValue': [value: string]
  open: []
}>()

const search = ref('')
const isOpen = ref(false)
const selectElement = ref<HTMLElement | null>(null)
const selectedUser = computed(
  () => props.users.find((user) => user.id === props.modelValue) ?? null,
)
const filteredUsers = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return props.users
  return props.users.filter((user) =>
    `${user.name || ''} ${user.email || ''} ${user.role || ''}`.toLowerCase().includes(query),
  )
})
const displayName = computed(
  () =>
    selectedUser.value?.name || (props.modelValue ? `User ${props.modelValue}` : 'Select an owner'),
)

function formatRole(role?: string): string {
  if (!role) return 'User'
  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function toggle(): void {
  if (props.disabled) return
  isOpen.value = !isOpen.value
  if (isOpen.value) emit('open')
}

function selectUser(user: UserProfile): void {
  emit('update:modelValue', user.id)
  isOpen.value = false
  search.value = ''
}

function closeOnOutsideClick(event: PointerEvent): void {
  if (selectElement.value && !selectElement.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => document.addEventListener('pointerdown', closeOnOutsideClick))
onUnmounted(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
</script>

<template>
  <div ref="selectElement" class="user-select" :class="{ 'is-open': isOpen }">
    <div v-if="isOpen" class="user-select__menu" @click.stop>
      <label class="user-select__search">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          v-model="search"
          type="search"
          placeholder="Search team members…"
          :aria-label="`Search ${label.toLowerCase()}s`"
        />
      </label>
      <div
        class="user-select__options"
        role="listbox"
        :aria-label="`Available ${label.toLowerCase()}s`"
      >
        <p v-if="isLoading" class="user-select__message" role="status">
          <span class="user-select__spinner" aria-hidden="true"></span>Loading users…
        </p>
        <p v-else-if="error" class="user-select__message" role="alert">{{ error }}</p>
        <p v-else-if="filteredUsers.length === 0" class="user-select__message">
          {{ search ? 'No users match your search.' : 'No users available.' }}
        </p>
        <button
          v-for="(user, index) in filteredUsers"
          :key="user.id"
          class="user-select__option"
          :class="[{ 'is-selected': user.id === modelValue }, `avatar-tone-${index % 4}`]"
          type="button"
          role="option"
          :aria-selected="user.id === modelValue"
          @click="selectUser(user)"
        >
          <span class="user-select__avatar" aria-hidden="true">
            {{ (user.name || `User ${user.id}`).slice(0, 2).toUpperCase() }}
          </span>
          <span class="user-select__copy">
            <strong>{{ user.name || `User ${user.id}` }}</strong>
            <small>{{ user.email || 'No email provided' }}</small>
          </span>
          <span v-if="user.id === currentUserId" class="user-select__current">Current</span>
          <span v-else class="user-select__role">{{ formatRole(user.role) }}</span>
          <svg
            v-if="user.id === modelValue"
            class="user-select__check"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="m4 10 4 4 8-8" />
          </svg>
        </button>
      </div>
    </div>
    <button
      class="user-select__trigger"
      type="button"
      :disabled="disabled"
      :aria-label="`${label}: ${displayName}`"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <span class="user-select__avatar" aria-hidden="true">{{
        displayName.slice(0, 2).toUpperCase()
      }}</span>
      <span class="user-select__copy">
        <strong>{{ displayName }}</strong>
        <small>{{ selectedUser?.email || 'Owner account' }}</small>
      </span>
      <svg class="user-select__chevron" viewBox="0 0 20 20" aria-hidden="true">
        <path :d="isOpen ? 'm6 12 4-4 4 4' : 'm6 8 4 4 4-4'" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.user-select {
  position: relative;
  min-height: 66px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.user-select.is-open {
  border-color: #4f46c7;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 14%);
}
.user-select__trigger {
  display: flex;
  width: 100%;
  min-height: 64px;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.user-select__trigger:disabled {
  cursor: not-allowed;
}
.user-select__avatar {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
  font-weight: 600;
}
.user-select__copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}
.user-select__copy strong,
.user-select__copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.user-select__copy strong {
  color: #202233;
  font-size: 14px;
  font-weight: 500;
}
.user-select__copy small {
  color: #727787;
  font-size: 12px;
}
.user-select__chevron {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.user-select__menu {
  position: absolute;
  z-index: 8;
  right: -1px;
  bottom: calc(100% + 8px);
  left: -1px;
  overflow: hidden;
  border: 1px solid #d5dae5;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 34px rgb(22 24 38 / 18%);
}
.user-select__search {
  display: flex;
  height: 54px;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-bottom: 1px solid #edeef3;
  background: #fcfcfd;
}
.user-select__search svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.user-select__search input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid #4f46c7;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.user-select__options {
  display: grid;
  max-height: 225px;
  gap: 2px;
  overflow-y: auto;
  padding: 6px;
}
.user-select__option {
  display: flex;
  min-width: 0;
  min-height: 54px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #202233;
  text-align: left;
  cursor: pointer;
}
.user-select__option:hover,
.user-select__option.is-selected {
  background: #f0effb;
}
.user-select__option .user-select__avatar {
  width: 32px;
  height: 32px;
}
.avatar-tone-1 .user-select__avatar {
  background: #f3e8ff;
  color: #9333ea;
}
.avatar-tone-2 .user-select__avatar {
  background: #d1fae5;
  color: #047857;
}
.avatar-tone-3 .user-select__avatar {
  background: #fef3c7;
  color: #b45309;
}
.user-select__option .user-select__copy {
  flex: 1;
}
.user-select__option .user-select__copy strong {
  font-size: 12px;
  font-weight: 600;
}
.user-select__option .user-select__copy small {
  font-size: 11px;
}
.user-select__current,
.user-select__role {
  flex: 0 0 auto;
  color: #727787;
  font-size: 11px;
}
.user-select__current {
  padding: 3px 6px;
  border: 1px solid rgb(79 70 199 / 18%);
  border-radius: 4px;
  background: #fff;
  color: #4f46c7;
  font-size: 10px;
}
.user-select__check {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #4f46c7;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.user-select__message {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  color: #727787;
  font-size: 12px;
}
.user-select__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid #e4e3f3;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: user-select-spin 0.75s linear infinite;
}
@keyframes user-select-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
