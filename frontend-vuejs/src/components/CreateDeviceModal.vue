<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { apiRequest } from '@/services/api'

type UserProfile = {
  id: string
  name?: string
  email?: string
  role?: string
  status?: string
}

const emit = defineEmits<{
  close: []
  created: []
}>()

const deviceName = ref('')
const ownerUsers = ref<UserProfile[]>([])
const currentUser = ref<UserProfile | null>(null)
const selectedOwnerId = ref('')
const ownerSearch = ref('')
const errorMessage = ref('')
const ownerError = ref('')
const isSaving = ref(false)
const isLoadingUsers = ref(false)
const usersLoaded = ref(false)
const isOwnerDropdownOpen = ref(false)
const dialogElement = ref<HTMLElement | null>(null)
const ownerControlElement = ref<HTMLElement | null>(null)

const selectedOwner = computed(
  () =>
    ownerUsers.value.find((user) => user.id === selectedOwnerId.value) ||
    (currentUser.value?.id === selectedOwnerId.value ? currentUser.value : null),
)
const filteredOwnerUsers = computed(() => {
  const query = ownerSearch.value.trim().toLowerCase()
  if (!query) return ownerUsers.value
  return ownerUsers.value.filter((user) =>
    `${user.name || ''} ${user.email || ''} ${user.role || ''}`.toLowerCase().includes(query),
  )
})

function formatOwnerRole(role?: string): string {
  if (!role) return 'User'
  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

async function loadCurrentUser(): Promise<void> {
  try {
    const response = await apiRequest<UserProfile>('/users/me')
    currentUser.value = response.data || null
    if (response.data) {
      selectedOwnerId.value = response.data.id
      ownerUsers.value = [response.data]
    }
  } catch {
    // The device API permits omitting userId, so creation remains available if profile loading fails.
  }
}

async function loadOwnerUsers(): Promise<void> {
  if (usersLoaded.value || isLoadingUsers.value) return
  isLoadingUsers.value = true
  ownerError.value = ''
  try {
    const users: UserProfile[] = []
    let lastId = ''
    let canLoadMore = true

    while (canLoadMore) {
      const query = new URLSearchParams({ limit: '10' })
      if (lastId) query.set('lastId', lastId)
      const response = await apiRequest<UserProfile[]>(`/users?${query.toString()}`)
      const pageUsers = response.data || []
      users.push(...pageUsers.filter((user) => !users.some((existing) => existing.id === user.id)))

      const nextLastId = pageUsers.at(-1)?.id || ''
      canLoadMore = Boolean(
        (response.pagination?.canNext ||
          (response.pagination as { hasNextPage?: boolean } | undefined)?.hasNextPage) &&
        nextLastId &&
        nextLastId !== lastId,
      )
      lastId = nextLastId
    }

    ownerUsers.value = users
    if (currentUser.value && !users.some((user) => user.id === currentUser.value?.id)) {
      ownerUsers.value.unshift(currentUser.value)
    }
    usersLoaded.value = true
  } catch (error) {
    ownerError.value = error instanceof Error ? error.message : 'Unable to load owners.'
  } finally {
    isLoadingUsers.value = false
  }
}

function toggleOwnerDropdown(): void {
  isOwnerDropdownOpen.value = !isOwnerDropdownOpen.value
  if (isOwnerDropdownOpen.value) void loadOwnerUsers()
}

function chooseOwner(user: UserProfile): void {
  selectedOwnerId.value = user.id
  isOwnerDropdownOpen.value = false
  ownerSearch.value = ''
}

function closeOwnerDropdownOnOutsideClick(event: PointerEvent): void {
  if (ownerControlElement.value && !ownerControlElement.value.contains(event.target as Node)) {
    isOwnerDropdownOpen.value = false
  }
}

async function createDevice(): Promise<void> {
  const name = deviceName.value.trim()
  if (!name) {
    errorMessage.value = 'Enter a device name to continue.'
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    const payload: { name: string; userId?: string } = { name }
    if (selectedOwnerId.value) payload.userId = selectedOwnerId.value
    await apiRequest('/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    emit('created')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create this device.'
  } finally {
    isSaving.value = false
  }
}

function close(): void {
  if (!isSaving.value) emit('close')
}

const previousBodyOverflow = document.body.style.overflow
onMounted(() => {
  document.body.style.overflow = 'hidden'
  document.addEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
  dialogElement.value?.focus()
  void loadCurrentUser()
})
onUnmounted(() => {
  document.body.style.overflow = previousBodyOverflow
  document.removeEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
})
</script>

<template>
  <Teleport to="body">
    <div class="create-device-backdrop" @click.self="close" @keydown.esc.stop.prevent="close">
      <section
        ref="dialogElement"
        class="create-device-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-device-title"
        tabindex="-1"
      >
        <header class="create-device-header">
          <span class="create-device-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
              <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
              <path d="M7 7.5h.01M7 16.5h.01" />
            </svg>
          </span>
          <div class="create-device-heading">
            <h2 id="create-device-title">Create device</h2>
            <p>Name your device and assign an owner.</p>
          </div>
          <button
            class="create-device-close"
            type="button"
            aria-label="Close create device dialog"
            :disabled="isSaving"
            @click="close"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>

        <form class="create-device-form" @submit.prevent="createDevice">
          <p v-if="errorMessage" class="create-device-error" role="alert">{{ errorMessage }}</p>

          <div class="create-device-field">
            <label for="create-device-name">Device name</label>
            <input
              id="create-device-name"
              v-model="deviceName"
              type="text"
              maxlength="120"
              autocomplete="off"
              placeholder="Enter device name"
              :disabled="isSaving"
              autofocus
            />
          </div>

          <div class="create-owner-field">
            <div class="create-owner-label-line">
              <label for="create-device-owner">Owner</label>
              <span class="create-admin-badge">
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 1.8 13 3.7v3.2c0 3.2-2.1 5.4-5 7.1-2.9-1.7-5-3.9-5-7.1V3.7L8 1.8Z" />
                  <path d="m5.7 7.8 1.5 1.5 3.1-3.1" />
                </svg>
                Admins only
              </span>
            </div>
            <div
              ref="ownerControlElement"
              class="create-owner-select"
              :class="{ 'is-open': isOwnerDropdownOpen }"
            >
              <div v-if="isOwnerDropdownOpen" class="create-owner-menu" @click.stop>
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
                <div class="create-owner-options" role="listbox" aria-label="Available owners">
                  <p v-if="isLoadingUsers" class="create-owner-message" role="status">
                    <span class="create-owner-spinner" aria-hidden="true"></span>Loading users…
                  </p>
                  <p v-else-if="ownerError" class="create-owner-message" role="alert">
                    {{ ownerError }}
                  </p>
                  <p v-else-if="filteredOwnerUsers.length === 0" class="create-owner-message">
                    {{ ownerSearch ? 'No users match your search.' : 'No users available.' }}
                  </p>
                  <button
                    v-for="(user, index) in filteredOwnerUsers"
                    :key="user.id"
                    class="create-owner-option"
                    :class="[
                      `avatar-tone-${index % 4}`,
                      { 'is-selected': user.id === selectedOwnerId },
                    ]"
                    type="button"
                    role="option"
                    :aria-selected="user.id === selectedOwnerId"
                    @click="chooseOwner(user)"
                  >
                    <span class="create-owner-avatar" aria-hidden="true">
                      {{ (user.name || `User ${user.id}`).slice(0, 2).toUpperCase() }}
                    </span>
                    <span class="create-owner-copy">
                      <strong>{{ user.name || `User ${user.id}` }}</strong>
                      <small>{{ user.email || 'No email provided' }}</small>
                    </span>
                    <span class="create-owner-role">{{ formatOwnerRole(user.role) }}</span>
                    <svg
                      v-if="user.id === selectedOwnerId"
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
                id="create-device-owner"
                class="create-owner-trigger"
                type="button"
                :disabled="isSaving"
                :aria-label="`Owner: ${selectedOwner?.name || 'Select an owner'}`"
                :aria-expanded="isOwnerDropdownOpen"
                aria-haspopup="listbox"
                @click="toggleOwnerDropdown"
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
                  <path :d="isOwnerDropdownOpen ? 'm6 12 4-4 4 4' : 'm6 8 4 4 4-4'" />
                </svg>
              </button>
            </div>
            <small class="create-owner-hint"
              >Only admins can assign this device to another user.</small
            >
          </div>

          <footer class="create-device-footer">
            <button
              class="create-device-secondary"
              type="button"
              :disabled="isSaving"
              @click="close"
            >
              Cancel
            </button>
            <button
              class="create-device-primary"
              type="submit"
              :disabled="isSaving || !deviceName.trim()"
            >
              {{ isSaving ? 'Creating…' : 'Create device' }}
            </button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.create-device-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 24px;
  background: rgb(23 27 43 / 40%);
}
.create-device-modal {
  width: min(100%, 560px);
  overflow: visible;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 54px rgb(25 28 44 / 25%);
  outline: none;
}
.create-device-header {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 27px 27px 20px;
}
.create-device-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
}
.create-device-icon svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.create-device-heading {
  min-width: 0;
  flex: 1;
  padding-top: 1px;
}
.create-device-heading h2 {
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.3px;
  line-height: 1.35;
}
.create-device-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.5;
}
.create-device-close {
  display: grid;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  place-items: center;
  margin: 1px -5px 0 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.create-device-close:hover:not(:disabled) {
  background: #f3f4f7;
  color: #34364a;
}
.create-device-close:disabled {
  cursor: wait;
  opacity: 0.5;
}
.create-device-close svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.create-device-form {
  padding: 14px 31px 0;
}
.create-device-error {
  margin: 0 0 14px;
  color: #b42318;
  font-size: 13px;
}
.create-device-field,
.create-owner-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
}
.create-device-field {
  gap: 8px;
}
.create-device-field label,
.create-owner-label-line label {
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.create-device-field input {
  width: 100%;
  height: 48px;
  box-sizing: border-box;
  padding: 0 15px;
  border: 1px solid #d9dce6;
  border-radius: 8px;
  outline: none;
  background: #f8fafc;
  color: #202233;
  font: inherit;
  font-size: 14px;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease,
    background-color 140ms ease;
}
.create-device-field input::placeholder {
  color: #798091;
}
.create-device-field input:focus {
  border-color: #7770d5;
  background: #fff;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.create-device-field input:disabled {
  background: #f7f8fb;
}
.create-owner-field {
  margin-top: 24px;
}
.create-owner-label-line {
  display: flex;
  min-height: 20px;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.create-owner-label-line label {
  margin: 0;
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
.create-owner-trigger:disabled {
  cursor: not-allowed;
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
.create-device-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin: 32px -31px 0;
  padding: 20px 31px;
  border-top: 1px solid #edeef3;
  border-radius: 0 0 12px 12px;
  background: #fcfcfe;
}
.create-device-secondary,
.create-device-primary {
  min-height: 42px;
  padding: 0 18px;
  border-radius: 8px;
  font: inherit;
  font-size: 14px;
  font-weight: 550;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    opacity 140ms ease;
}
.create-device-secondary {
  border: 1px solid #d9dce6;
  background: #fff;
  color: #202233;
}
.create-device-secondary:hover:not(:disabled) {
  background: #f7f8fb;
}
.create-device-primary {
  border: 1px solid #4f46c7;
  background: #4f46c7;
  color: #fff;
}
.create-device-primary:hover:not(:disabled) {
  background: #433bb6;
}
.create-device-secondary:disabled,
.create-device-primary:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.create-device-secondary:focus-visible,
.create-device-primary:focus-visible,
.create-device-close:focus-visible,
.create-owner-trigger:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
@media (max-width: 620px) {
  .create-device-backdrop {
    align-items: start;
    padding: 14px;
  }
  .create-device-header {
    gap: 12px;
    padding: 20px 20px 17px;
  }
  .create-device-form {
    padding: 12px 20px 0;
  }
  .create-device-footer {
    margin: 28px -20px 0;
    padding: 16px 20px;
  }
}
</style>
