<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { apiRequest } from '@/services/api'

type DeviceDetails = {
  id: string
  name: string
  status: string
  token: string
  userId: string
}
type Profile = { id: string; name?: string; email?: string; role?: string; status?: string }

const props = defineProps<{ deviceId: string }>()
const emit = defineEmits<{
  close: []
  saved: [device: Pick<DeviceDetails, 'id' | 'name' | 'status'>]
}>()

const device = ref<DeviceDetails | null>(null)
const currentOwner = ref<Profile | null>(null)
const ownerUsers = ref<Profile[]>([])
const selectedOwnerId = ref('')
const deviceName = ref('')
const isLoading = ref(true)
const isSaving = ref(false)
const isLoadingUsers = ref(false)
const usersLoaded = ref(false)
const isOwnerDropdownOpen = ref(false)
const ownerSearch = ref('')
const isEditingName = ref(false)
const errorMessage = ref('')
const feedback = ref('')
const statusMessage = ref('')
const dialogElement = ref<HTMLElement | null>(null)
const ownerControlElement = ref<HTMLElement | null>(null)
const hasChanges = computed(
  () =>
    deviceName.value.trim() !== (device.value?.name || '') ||
    selectedOwnerId.value !== (device.value?.userId || ''),
)
const isOnline = computed(() => device.value?.status.toLowerCase() === 'online')
const selectedOwner = computed(
  () =>
    ownerUsers.value.find((user) => user.id === selectedOwnerId.value) ||
    (currentOwner.value?.id === selectedOwnerId.value ? currentOwner.value : null),
)
const ownerName = computed(() => {
  if (!device.value) return 'Loading owner…'
  return selectedOwner.value?.name || `User ${selectedOwnerId.value || device.value.userId}`
})
const ownerEmail = computed(() => selectedOwner.value?.email || 'Owner account')
const filteredOwnerUsers = computed(() => {
  const search = ownerSearch.value.trim().toLowerCase()
  if (!search) return ownerUsers.value
  return ownerUsers.value.filter((user) =>
    `${user.name || ''} ${user.email || ''} ${user.role || ''}`.toLowerCase().includes(search),
  )
})

async function loadDevice(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = await apiRequest<DeviceDetails>(
      `/devices/${encodeURIComponent(props.deviceId)}`,
    )
    if (!response.data) throw new Error('Device details were not returned by the server.')
    device.value = response.data
    deviceName.value = response.data.name
    selectedOwnerId.value = response.data.userId

    try {
      const ownerResponse = await apiRequest<Profile>(
        `/users/${encodeURIComponent(response.data.userId)}`,
      )
      currentOwner.value = ownerResponse.data || null
    } catch {
      // Device details remain usable when owner details are unavailable.
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load device details.'
  } finally {
    isLoading.value = false
  }
}

async function loadOwnerUsers(): Promise<void> {
  if (usersLoaded.value || isLoadingUsers.value) return
  isLoadingUsers.value = true
  errorMessage.value = ''
  try {
    const users: Profile[] = []
    let lastId = ''
    let canLoadMore = true

    while (canLoadMore) {
      const query = new URLSearchParams({ limit: '10' })
      if (lastId) query.set('lastId', lastId)
      const response = await apiRequest<Profile[]>(`/users?${query.toString()}`)
      const pageUsers = response.data || []
      users.push(...pageUsers.filter((user) => !users.some((existing) => existing.id === user.id)))

      const nextLastId = pageUsers.at(-1)?.id || ''
      canLoadMore = Boolean(response.pagination?.canNext && nextLastId && nextLastId !== lastId)
      lastId = nextLastId
    }

    ownerUsers.value = users
    if (currentOwner.value && !users.some((user) => user.id === currentOwner.value?.id)) {
      ownerUsers.value.unshift(currentOwner.value)
    }
    usersLoaded.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load users.'
  } finally {
    isLoadingUsers.value = false
  }
}

function toggleOwnerDropdown(): void {
  isOwnerDropdownOpen.value = !isOwnerDropdownOpen.value
  if (isOwnerDropdownOpen.value) void loadOwnerUsers()
}

function chooseOwner(user: Profile): void {
  selectedOwnerId.value = user.id
  isOwnerDropdownOpen.value = false
  ownerSearch.value = ''
}

function formatRole(role?: string): string {
  if (!role) return 'User'
  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function closeOwnerDropdownOnOutsideClick(event: PointerEvent): void {
  if (ownerControlElement.value && !ownerControlElement.value.contains(event.target as Node)) {
    isOwnerDropdownOpen.value = false
  }
}

async function saveChanges(): Promise<void> {
  if (!device.value || !hasChanges.value) return
  const name = deviceName.value.trim()
  if (!name) {
    errorMessage.value = 'Device name cannot be empty.'
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    await apiRequest(`/devices/${encodeURIComponent(device.value.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name, userId: selectedOwnerId.value }),
    })
    device.value.name = name
    device.value.userId = selectedOwnerId.value
    currentOwner.value = selectedOwner.value
    deviceName.value = name
    isEditingName.value = false
    emit('saved', { id: device.value.id, name, status: device.value.status })
    statusMessage.value = 'Device changes saved.'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save device changes.'
  } finally {
    isSaving.value = false
  }
}

async function copyValue(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    feedback.value = `${label} copied.`
  } catch {
    feedback.value = `Unable to copy the ${label.toLowerCase()}.`
  }
  window.setTimeout(() => (feedback.value = ''), 2400)
}

function close(): void {
  emit('close')
}

const previousBodyOverflow = document.body.style.overflow
onMounted(() => {
  document.body.style.overflow = 'hidden'
  document.addEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
  dialogElement.value?.focus()
  void loadDevice()
})
onUnmounted(() => {
  document.body.style.overflow = previousBodyOverflow
  document.removeEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
})
</script>

<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="close" @keydown.esc="close">
      <section
        ref="dialogElement"
        class="device-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="device ? `Device details: ${device.name}` : 'Device details'"
        tabindex="-1"
      >
        <header class="modal-header">
          <span class="modal-device-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
              <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
              <path d="M7 7.5h.01M7 16.5h.01" />
            </svg>
          </span>
          <div class="modal-heading">
            <div class="title-line">
              <h2>{{ device?.name || 'Device details' }}</h2>
              <span v-if="device" class="device-state" :class="isOnline ? 'online' : 'offline'">
                <i aria-hidden="true"></i>{{ isOnline ? 'Active' : 'Inactive' }}
              </span>
            </div>
            <p>
              Inspect device telemetry, server parameters, and live client telemetry attributes.
            </p>
          </div>
          <button
            class="close-button"
            type="button"
            aria-label="Close device details"
            @click="close"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>

        <nav class="modal-tabs" aria-label="Device detail sections">
          <button class="tab-button is-active" type="button" aria-current="page">General</button>
          <button class="tab-button" type="button" disabled title="Coming soon">Attributes</button>
          <button class="tab-button" type="button" disabled title="Coming soon">Telemetry</button>
          <button class="tab-button" type="button" disabled title="Coming soon">Alarms</button>
        </nav>

        <div class="modal-content">
          <p v-if="errorMessage" class="modal-error" role="alert">{{ errorMessage }}</p>
          <div v-if="isLoading" class="modal-loading" role="status">
            <span class="spinner" aria-hidden="true"></span>Loading device details…
          </div>
          <div v-else-if="device" class="general-form">
            <div class="form-column">
              <div class="field-group">
                <label for="device-name">Device name</label>
                <div class="input-shell">
                  <input
                    id="device-name"
                    v-model="deviceName"
                    :disabled="!isEditingName || isSaving"
                    maxlength="120"
                    autocomplete="off"
                  />
                  <button
                    class="field-action"
                    type="button"
                    :aria-label="isEditingName ? 'Stop editing device name' : 'Edit device name'"
                    @click="isEditingName = !isEditingName"
                  >
                    <svg v-if="!isEditingName" viewBox="0 0 20 20" aria-hidden="true">
                      <path
                        d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z"
                      />
                    </svg>
                    <svg v-else viewBox="0 0 20 20" aria-hidden="true">
                      <path d="m5 10 3.2 3.2L15.5 6" />
                    </svg>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <label for="device-id">Device ID</label>
                <div class="input-shell readonly-shell">
                  <input id="device-id" :value="device.id" readonly />
                  <button
                    class="field-action"
                    type="button"
                    aria-label="Copy device ID"
                    @click="copyValue(device.id, 'Device ID')"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                      <path
                        d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              <div class="field-group token-group">
                <label for="device-token">Device token</label>
                <div class="input-shell readonly-shell">
                  <input
                    id="device-token"
                    value="••••••••••••••••••••"
                    readonly
                    aria-label="Device token hidden"
                  />
                  <button
                    class="field-action"
                    type="button"
                    aria-label="Copy device token"
                    @click="copyValue(device.token, 'Device token')"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                      <path
                        d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                      />
                    </svg>
                  </button>
                </div>
                <small>Keep this token private. Use the copy icon to copy the full token.</small>
              </div>

              <div class="owner-group">
                <div class="owner-label-line">
                  <label for="device-owner">Owner</label>
                  <span class="admin-badge">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M8 1.8 13 3.7v3.2c0 3.2-2.1 5.4-5 7.1-2.9-1.7-5-3.9-5-7.1V3.7L8 1.8Z"
                      />
                      <path d="m5.7 7.8 1.5 1.5 3.1-3.1" />
                    </svg>
                    Admins only
                  </span>
                </div>
                <div
                  ref="ownerControlElement"
                  class="owner-select-wrap"
                  :class="{ 'is-open': isOwnerDropdownOpen }"
                >
                  <div v-if="isOwnerDropdownOpen" class="owner-menu" @click.stop>
                    <div class="owner-search-wrap">
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <circle cx="8.5" cy="8.5" r="5.5" />
                        <path d="m13 13 4 4" />
                      </svg>
                      <input
                        v-model="ownerSearch"
                        type="search"
                        placeholder="Search team members…"
                        aria-label="Search team members"
                      />
                    </div>
                    <div class="owner-options" role="listbox" aria-label="Available owners">
                      <p v-if="isLoadingUsers" class="owner-list-message" role="status">
                        <span class="spinner" aria-hidden="true"></span>Loading users…
                      </p>
                      <p v-else-if="filteredOwnerUsers.length === 0" class="owner-list-message">
                        {{ ownerSearch ? 'No users match your search.' : 'No users available.' }}
                      </p>
                      <button
                        v-for="(user, index) in filteredOwnerUsers"
                        :key="user.id"
                        class="owner-option"
                        :class="[
                          { 'is-selected': user.id === selectedOwnerId },
                          `avatar-tone-${index % 4}`,
                        ]"
                        type="button"
                        role="option"
                        :aria-selected="user.id === selectedOwnerId"
                        @click="chooseOwner(user)"
                      >
                        <span class="owner-avatar" aria-hidden="true">{{
                          (user.name || `User ${user.id}`).slice(0, 2).toUpperCase()
                        }}</span>
                        <span class="owner-copy">
                          <strong>{{ user.name || `User ${user.id}` }}</strong>
                          <small>{{ user.email || 'No email provided' }}</small>
                        </span>
                        <span v-if="user.id === device.userId" class="owner-current-badge"
                          >Current</span
                        >
                        <span v-else class="owner-role-label">{{ formatRole(user.role) }}</span>
                        <svg
                          v-if="user.id === selectedOwnerId"
                          class="owner-option-check"
                          viewBox="0 0 20 20"
                          aria-hidden="true"
                        >
                          <path d="m4 10 4 4 8-8" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  <button
                    id="device-owner"
                    class="owner-trigger"
                    type="button"
                    :disabled="isSaving"
                    :aria-label="`Owner: ${ownerName}`"
                    :aria-expanded="isOwnerDropdownOpen"
                    aria-haspopup="listbox"
                    @click="toggleOwnerDropdown"
                  >
                    <span class="owner-avatar" aria-hidden="true">{{
                      ownerName.slice(0, 2).toUpperCase()
                    }}</span>
                    <span class="owner-copy">
                      <strong>{{ ownerName }}</strong>
                      <small>{{ ownerEmail }}</small>
                    </span>
                    <svg class="owner-chevron" viewBox="0 0 20 20" aria-hidden="true">
                      <path :d="isOwnerDropdownOpen ? 'm6 12 4-4 4 4' : 'm6 8 4 4 4-4'" />
                    </svg>
                  </button>
                </div>
                <small>Only admins can assign this device to another user.</small>
              </div>
            </div>

            <div class="help-column" aria-hidden="true">
              <p>
                <span class="info-icon">i</span>Name of the device, can be edited to identify this
                unit in dashboards.
              </p>
              <p>
                <span class="info-icon">i</span>Unique device identifier used for API endpoints and
                MQTT gateway routing.
              </p>
              <p>
                <span class="info-icon">i</span>Authentication token used by the device to securely
                connect and push data.
              </p>
              <p class="owner-help">
                <span class="info-icon">i</span>Designated owner with administration privileges over
                this device.
              </p>
            </div>
          </div>
        </div>

        <footer class="modal-footer">
          <span class="feedback-message" role="status">{{ feedback || statusMessage }}</span>
          <div class="footer-actions">
            <button class="cancel-button" type="button" @click="close">Cancel</button>
            <button
              class="save-button"
              type="button"
              :disabled="isLoading || isSaving || !hasChanges"
              @click="saveChanges"
            >
              {{ isSaving ? 'Saving…' : 'Save changes' }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 28px;
  background: rgb(25 28 42 / 42%);
  backdrop-filter: blur(2px);
}
.device-modal {
  display: flex;
  width: min(960px, 100%);
  max-height: min(774px, calc(100vh - 56px));
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.modal-header {
  display: flex;
  min-height: 88px;
  align-items: center;
  gap: 18px;
  padding: 22px 28px;
}
.modal-device-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
}
.modal-device-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.modal-heading {
  min-width: 0;
  flex: 1;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 12px;
}
.title-line h2 {
  overflow: hidden;
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.35px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-state {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border-radius: 12px;
  background: #f3f4f7;
  color: #727787;
  font-size: 12px;
}
.device-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #727787;
}
.device-state.online {
  background: #edf8f2;
  color: #557366;
}
.device-state.online i {
  background: #10b981;
}
.modal-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
}
.close-button,
.field-action {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.close-button {
  width: 32px;
  height: 32px;
  margin-left: auto;
}
.close-button:hover,
.field-action:hover {
  color: #4f46c7;
}
.close-button svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.modal-tabs {
  display: flex;
  min-height: 59px;
  align-items: stretch;
  gap: 8px;
  padding: 0 28px;
  border-bottom: 1px solid #edeef3;
}
.tab-button {
  position: relative;
  min-width: 84px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #727787;
  font-size: 14px;
  font-weight: 500;
}
.tab-button.is-active {
  color: #4f46c7;
  font-weight: 600;
}
.tab-button.is-active::after {
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2px;
  background: #4f46c7;
  content: '';
}
.tab-button:disabled {
  cursor: not-allowed;
  opacity: 1;
}
.modal-content {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 28px;
}
.general-form {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(250px, 0.9fr);
  gap: 28px;
}
.form-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.field-group label,
.owner-label-line > label {
  display: block;
  margin-bottom: 9px;
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.input-shell {
  display: flex;
  height: 48px;
  align-items: center;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #f8fafc;
}
.input-shell:focus-within {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.input-shell input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 16px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font-size: 14px;
}
.input-shell input:disabled {
  opacity: 1;
  color: #202233;
  -webkit-text-fill-color: #202233;
}
.readonly-shell input {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
}
.field-action {
  width: 44px;
  height: 42px;
}
.field-action svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.55;
}
.token-group small,
.owner-group > small {
  display: block;
  margin-top: 8px;
  color: #727787;
  font-size: 12px;
}
.owner-group {
  margin-top: 1px;
  padding-top: 24px;
  border-top: 1px solid #edeef3;
}
.owner-label-line {
  display: flex;
  min-height: 20px;
  align-items: center;
  gap: 10px;
  margin-bottom: 9px;
}
.owner-label-line > label {
  margin: 0;
}
.admin-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 4px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
}
.admin-badge svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.3;
}
.owner-select-wrap {
  position: relative;
  min-height: 66px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.owner-select-wrap.is-open {
  border-color: #4f46c7;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 14%);
}
.owner-trigger {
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
.owner-trigger:disabled {
  cursor: not-allowed;
}
.owner-menu {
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
.owner-search-wrap {
  display: flex;
  height: 54px;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-bottom: 1px solid #edeef3;
  background: #fcfcfd;
}
.owner-search-wrap svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.owner-search-wrap input {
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
.owner-search-wrap input::placeholder {
  color: #727787;
}
.owner-options {
  display: grid;
  max-height: 225px;
  gap: 2px;
  overflow-y: auto;
  padding: 6px;
}
.owner-option {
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
.owner-option:hover,
.owner-option.is-selected {
  background: #f0effb;
}
.owner-option .owner-avatar {
  width: 32px;
  height: 32px;
  background: #f0effb;
  color: #4f46c7;
}
.owner-option.avatar-tone-1 .owner-avatar {
  background: #f3e8ff;
  color: #9333ea;
}
.owner-option.avatar-tone-2 .owner-avatar {
  background: #d1fae5;
  color: #047857;
}
.owner-option.avatar-tone-3 .owner-avatar {
  background: #fef3c7;
  color: #b45309;
}
.owner-option .owner-copy {
  flex: 1;
}
.owner-option .owner-copy strong {
  font-size: 12px;
  font-weight: 600;
}
.owner-option .owner-copy small {
  font-size: 11px;
}
.owner-current-badge {
  padding: 3px 6px;
  border: 1px solid rgb(79 70 199 / 18%);
  border-radius: 4px;
  background: #fff;
  color: #4f46c7;
  font-size: 10px;
}
.owner-role-label {
  color: #727787;
  font-size: 11px;
}
.owner-option-check {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #4f46c7;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.owner-list-message {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  color: #727787;
  font-size: 12px;
}
.owner-list-message .spinner {
  width: 14px;
  height: 14px;
}
.owner-avatar {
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
.owner-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.owner-copy strong {
  overflow: hidden;
  color: #202233;
  font-size: 14px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.owner-copy small {
  color: #727787;
  font-size: 12px;
}
.owner-chevron {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  margin-left: auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.help-column {
  display: flex;
  flex-direction: column;
  gap: 49px;
  padding-top: 25px;
}
.help-column p {
  display: flex;
  box-sizing: border-box;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.help-column .owner-help {
  min-height: 141px;
  padding-top: 64px;
  border-top: 1px solid #edeef3;
}
.info-icon {
  display: inline-grid;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  place-items: center;
  border: 1.5px solid #727787;
  border-radius: 50%;
  color: #727787;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
.modal-loading {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  font-size: 14px;
}
.spinner {
  width: 18px;
  height: 18px;
  border: 2px solid #e4e3f3;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}
.modal-error {
  margin: 0 0 18px;
  padding: 10px 12px;
  border-radius: 6px;
  background: #fff2f0;
  color: #b42318;
  font-size: 13px;
}
.modal-footer {
  display: flex;
  min-height: 82px;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.feedback-message {
  color: #23845b;
  font-size: 13px;
}
.footer-actions {
  display: flex;
  gap: 12px;
  margin-left: auto;
}
.cancel-button,
.save-button {
  min-height: 42px;
  padding: 0 20px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.cancel-button {
  border: 1px solid #d5dae5;
  background: #fff;
  color: #202233;
}
.save-button {
  border: 1px solid #4f46c7;
  background: #4f46c7;
  color: #fff;
  font-weight: 600;
}
.save-button:disabled {
  border-color: #aaa6e6;
  background: #aaa6e6;
  cursor: not-allowed;
}
.cancel-button:hover {
  border-color: #aaa6e6;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 700px) {
  .modal-backdrop {
    place-items: start center;
    padding: 14px;
  }
  .device-modal {
    max-height: calc(100vh - 28px);
  }
  .modal-header {
    gap: 12px;
    padding: 18px;
  }
  .title-line h2 {
    font-size: 17px;
  }
  .modal-heading p {
    font-size: 12px;
  }
  .modal-tabs {
    gap: 0;
    overflow-x: auto;
    padding: 0 14px;
  }
  .tab-button {
    min-width: 76px;
    padding: 0 10px;
    font-size: 13px;
  }
  .modal-content {
    padding: 20px 18px;
  }
  .general-form {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .help-column {
    display: none;
  }
  .modal-footer {
    min-height: 70px;
    padding: 12px 18px;
  }
}
@media (max-width: 420px) {
  .modal-device-icon {
    width: 38px;
    height: 38px;
  }
  .device-state {
    padding: 3px 7px;
    font-size: 11px;
  }
  .footer-actions {
    gap: 8px;
  }
  .cancel-button,
  .save-button {
    padding: 0 12px;
    font-size: 13px;
  }
}
</style>
