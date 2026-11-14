<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { UserProfile } from '@/types/user'

const props = withDefaults(
  defineProps<{
    users: UserProfile[]
    modelValue: string
    isLoading: boolean
    error: string
    label?: string
    hint?: string
    showLabel?: boolean
    showAdminBadge?: boolean
    idPrefix?: string
    menuPlacement?: 'above' | 'below'
    currentUserId?: string
    wideMenu?: boolean
  }>(),
  {
    label: 'Owner',
    hint: 'Only admins can assign this device to another user.',
    showLabel: true,
    showAdminBadge: true,
    idPrefix: 'create-device-owner',
    menuPlacement: 'above',
    wideMenu: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  requestUsers: []
}>()

const ownerSearch = ref('')
const isOpen = ref(false)
const controlElement = ref<HTMLElement | null>(null)
const optionsId = `${props.idPrefix}-options`

const selectedOwner = computed(
  () => props.users.find((user) => user.id === props.modelValue) || null,
)
const filteredUsers = computed(() => {
  const query = ownerSearch.value.trim().toLowerCase()
  if (!query) return props.users
  return props.users.filter((user) =>
    `${user.name || ''} ${user.email || ''} ${user.role || ''}`.toLowerCase().includes(query),
  )
})

function formatRole(role?: string): string {
  if (!role) return 'User'
  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function toggleDropdown(): void {
  isOpen.value = !isOpen.value
  if (isOpen.value) emit('requestUsers')
}

function chooseOwner(user: UserProfile): void {
  emit('update:modelValue', user.id)
  isOpen.value = false
  ownerSearch.value = ''
}

function closeOnOutsideClick(event: PointerEvent): void {
  if (controlElement.value && !controlElement.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => document.addEventListener('pointerdown', closeOnOutsideClick))
onUnmounted(() => document.removeEventListener('pointerdown', closeOnOutsideClick))
</script>

<template>
  <div class="create-owner-field">
    <div v-if="showLabel || showAdminBadge" class="create-owner-label-line">
      <span v-if="showLabel" class="create-owner-label">{{ label }}</span>
      <span v-if="showAdminBadge" class="create-admin-badge">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.8 13 3.7v3.2c0 3.2-2.1 5.4-5 7.1-2.9-1.7-5-3.9-5-7.1V3.7L8 1.8Z" />
          <path d="m5.7 7.8 1.5 1.5 3.1-3.1" />
        </svg>
        Admins only
      </span>
    </div>
    <div ref="controlElement" class="create-owner-select" :class="{ 'is-open': isOpen }">
      <div
        v-if="isOpen"
        class="create-owner-menu"
        :class="[`create-owner-menu--${menuPlacement}`, { 'create-owner-menu--wide': wideMenu }]"
        @click.stop
      >
        <div class="create-owner-search">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            v-model="ownerSearch"
            type="search"
            placeholder="Search users…"
            aria-label="Search users"
          />
        </div>
        <div
          :id="optionsId"
          class="create-owner-options"
          role="listbox"
          aria-label="Available owners"
        >
          <p v-if="isLoading" class="create-owner-message" role="status">
            <span class="create-owner-spinner" aria-hidden="true"></span>Loading users…
          </p>
          <p v-else-if="error" class="create-owner-message" role="alert">{{ error }}</p>
          <p v-else-if="filteredUsers.length === 0" class="create-owner-message">
            {{ ownerSearch ? 'No users match your search.' : 'No users available.' }}
          </p>
          <button
            v-for="(user, index) in filteredUsers"
            :key="user.id"
            class="create-owner-option"
            :class="[`avatar-tone-${index % 4}`, { 'is-selected': user.id === modelValue }]"
            type="button"
            role="option"
            :aria-selected="user.id === modelValue"
            @click="chooseOwner(user)"
          >
            <span class="create-owner-avatar" aria-hidden="true">
              {{ (user.name || `User ${user.id}`).slice(0, 2).toUpperCase() }}
            </span>
            <span class="create-owner-copy">
              <span class="create-owner-name-line">
                <strong>{{ user.name || `User ${user.id}` }}</strong>
                <span v-if="user.id === currentUserId" class="create-owner-current"> Current </span>
              </span>
              <small>{{ user.email || 'No email provided' }}</small>
            </span>
            <span class="create-owner-role">{{ formatRole(user.role) }}</span>
            <svg
              v-if="user.id === modelValue"
              class="create-owner-check"
              viewBox="0 0 20 20"
              aria-hidden="true"
            >
              <path d="m4 10 4 4 8-8" />
            </svg>
          </button>
        </div>
      </div>
      <button
        :id="idPrefix"
        class="create-owner-trigger"
        type="button"
        :aria-label="`Owner: ${selectedOwner?.name || 'Select an owner'}`"
        :aria-expanded="isOpen"
        aria-haspopup="listbox"
        :aria-controls="optionsId"
        @click="toggleDropdown"
      >
        <span class="create-owner-avatar" aria-hidden="true">
          {{
            selectedOwner
              ? (selectedOwner.name || `User ${selectedOwner.id}`).slice(0, 2).toUpperCase()
              : '?'
          }}
        </span>
        <span class="create-owner-copy">
          <strong>{{ selectedOwner?.name || 'Select an owner' }}</strong>
          <small>{{ selectedOwner?.email || 'Choose an admin account' }}</small>
        </span>
        <svg class="create-owner-chevron" viewBox="0 0 20 20" aria-hidden="true">
          <path :d="isOpen ? 'm6 12 4-4 4 4' : 'm6 8 4 4 4-4'" />
        </svg>
      </button>
    </div>
    <small v-if="hint" class="create-owner-hint">{{ hint }}</small>
  </div>
</template>

<style scoped>
.create-owner-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  margin-top: 24px;
}
.create-owner-label-line {
  display: flex;
  min-height: 20px;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.create-owner-label {
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.create-admin-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 4px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
  line-height: 1.2;
}
.create-admin-badge svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.3;
}
.create-owner-select {
  position: relative;
  min-height: 66px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.create-owner-select.is-open {
  border-color: #4f46c7;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 14%);
}
.create-owner-trigger {
  display: flex;
  width: 100%;
  min-height: 64px;
  align-items: center;
  gap: 12px;
  padding: 9px 14px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.create-owner-avatar {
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
.create-owner-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}
.create-owner-copy strong {
  overflow: hidden;
  color: #202233;
  font-size: 14px;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.create-owner-copy small {
  overflow: hidden;
  color: #727787;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.create-owner-chevron {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.create-owner-hint {
  display: block;
  margin-top: 8px;
  color: #727787;
  font-size: 12px;
}
.create-owner-menu {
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
.create-owner-menu--below {
  top: calc(100% + 8px);
  bottom: auto;
}
.create-owner-menu--wide {
  right: auto;
  left: -1px;
  width: max(100%, min(300px, calc(100vw - 32px)));
}
.create-owner-search {
  display: flex;
  height: 48px;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-bottom: 1px solid #edeef3;
  background: #fcfcfd;
}
.create-owner-search svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.create-owner-search input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid #d9dce6;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.create-owner-search input:focus {
  border-color: #4f46c7;
}
.create-owner-search input::placeholder {
  color: #727787;
}
.create-owner-options {
  display: grid;
  max-height: 225px;
  gap: 2px;
  overflow-y: auto;
  padding: 6px;
}
.create-owner-option {
  display: flex;
  min-width: 0;
  min-height: 54px;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #202233;
  text-align: left;
  cursor: pointer;
}
.create-owner-option:hover,
.create-owner-option.is-selected {
  background: #f0effb;
}
.create-owner-option .create-owner-avatar {
  width: 32px;
  height: 32px;
}
.create-owner-option.avatar-tone-1 .create-owner-avatar {
  background: #f3e8ff;
  color: #9333ea;
}
.create-owner-option.avatar-tone-2 .create-owner-avatar {
  background: #d1fae5;
  color: #047857;
}
.create-owner-option.avatar-tone-3 .create-owner-avatar {
  background: #fef3c7;
  color: #b45309;
}
.create-owner-option .create-owner-copy strong {
  font-size: 12px;
}
.create-owner-name-line {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}
.create-owner-name-line strong {
  min-width: 0;
}
.create-owner-current {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid #dcd9ff;
  border-radius: 4px;
  background: #fff;
  color: #4f46c7;
  font-size: 9px;
  font-weight: 500;
  line-height: 1.2;
}
.create-owner-option .create-owner-copy small {
  font-size: 11px;
}
.create-owner-role {
  flex: 0 0 auto;
  color: #727787;
  font-size: 11px;
}
.create-owner-check {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #4f46c7;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.create-owner-message {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 10px;
  color: #727787;
  font-size: 12px;
  text-align: center;
}
.create-owner-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid #e4e3f6;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: owner-spin 700ms linear infinite;
}
@keyframes owner-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
