<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import DeviceGeneralModal from '@/components/DeviceGeneralModal.vue'
import AddDeviceModal from '@/components/CreateDeviceModal.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import { webSocketContextKey, type NotificationWsEvent } from '@/composables/useWebSocket'
import { apiRequest } from '@/services/api'

type Device = { id: string; name: string; status: string }
type PageInfo = {
  page: number
  limit: number
  totalPage: number
  totalItem: number
  canNext: boolean
  canPrev: boolean
}

const DEVICE_ROW_HEIGHT = 71
const devices = ref<Device[]>([])
const page = ref(1)
const pageInfo = ref<PageInfo>({
  page: 1,
  limit: 10,
  totalPage: 0,
  totalItem: 0,
  canNext: false,
  canPrev: false,
})
const isLoading = ref(false)
const deletingDeviceId = ref('')
const devicePendingDelete = ref<Device | null>(null)
const deleteErrorMessage = ref('')
const selectedDeviceId = ref('')
const isAddDeviceOpen = ref(false)
const errorMessage = ref('')
const notice = ref('')
const deviceListElement = ref<HTMLElement | null>(null)
const tableHeaderElement = ref<HTMLElement | null>(null)
const listFooterElement = ref<HTMLElement | null>(null)
const errorMessageElement = ref<HTMLElement | null>(null)
let noticeTimeout: number | undefined
let loadRequestId = 0
const websocket = inject(webSocketContextKey)
if (!websocket) throw new Error('Device list WebSocket context is unavailable.')

const pageNumbers = computed(() => {
  const total = pageInfo.value.totalPage
  const start = Math.max(1, Math.min(page.value - 2, total - 4))
  return Array.from({ length: Math.min(total, 5) }, (_, index) => start + index)
})
const tableHeight = computed(() => {
  const visibleRows = isLoading.value
    ? Math.max(devices.value.length, 3)
    : devices.value.length || 2.5
  return 49 + visibleRows * DEVICE_ROW_HEIGHT
})
const rangeStart = computed(() =>
  pageInfo.value.totalItem === 0 ? 0 : (pageInfo.value.page - 1) * pageInfo.value.limit + 1,
)
const rangeEnd = computed(() =>
  Math.min(pageInfo.value.page * pageInfo.value.limit, pageInfo.value.totalItem),
)

function showNotice(message: string): void {
  notice.value = message
  if (noticeTimeout) window.clearTimeout(noticeTimeout)
  noticeTimeout = window.setTimeout(() => (notice.value = ''), 3000)
}

function handleDeviceEvent(event: NotificationWsEvent): void {
  const eventType = event.event.split(':').at(-1)
  if (eventType !== 'DEVICE_ONLINE' && eventType !== 'DEVICE_OFFLINE') return

  const data = event.data && typeof event.data === 'object' ? event.data : null
  const detail =
    event.detail && typeof event.detail === 'object'
      ? event.detail
      : data && 'detail' in data && typeof data.detail === 'object'
        ? data.detail
        : null
  const deviceId =
    (detail && 'deviceId' in detail ? String(detail.deviceId) : '') ||
    (data && 'deviceId' in data ? String(data.deviceId) : '') ||
    (typeof event.deviceId === 'string' ? event.deviceId : '')
  if (!deviceId) return

  const status = eventType === 'DEVICE_ONLINE' ? 'online' : 'offline'
  const listedDevice = devices.value.find((device) => device.id === deviceId)
  if (listedDevice) listedDevice.status = status
  const message =
    (typeof event.message === 'string' && event.message) ||
    (data && 'message' in data && typeof data.message === 'string' ? data.message : '')
  if (message) showNotice(message)
}

const unsubscribeDeviceEvents = websocket.subscribeEvents(handleDeviceEvent)

function openDevice(device: Device): void {
  selectedDeviceId.value = device.id
}

function calculatePageLimit(): boolean {
  const list = deviceListElement.value
  const tableHeader = tableHeaderElement.value
  const footer = listFooterElement.value
  if (!list || !tableHeader || !footer) return false

  const errorElement = errorMessageElement.value
  const errorHeight = errorElement
    ? errorElement.getBoundingClientRect().height +
      Number.parseFloat(window.getComputedStyle(errorElement).marginBottom)
    : 0
  const availableHeight =
    list.clientHeight -
    tableHeader.getBoundingClientRect().height -
    footer.getBoundingClientRect().height -
    errorHeight -
    2
  const nextLimit = Math.max(1, Math.floor(availableHeight / DEVICE_ROW_HEIGHT))

  if (nextLimit === pageInfo.value.limit) return false
  pageInfo.value = { ...pageInfo.value, limit: nextLimit }
  return true
}

function recalculatePageLimit(): void {
  if (!calculatePageLimit()) return
  if (page.value !== 1) page.value = 1
  else void loadDevices()
}

async function loadDevices(): Promise<void> {
  const requestId = ++loadRequestId
  const requestedPage = page.value
  const requestedLimit = pageInfo.value.limit
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = await apiRequest<Device[]>(
      `/devices?limit=${requestedLimit}&page=${requestedPage}`,
    )
    if (requestId !== loadRequestId) return
    devices.value = Array.isArray(response.data) ? response.data : []
    pageInfo.value = response.pagination || {
      ...pageInfo.value,
      page: requestedPage,
      totalItem: devices.value.length,
      totalPage: devices.value.length ? 1 : 0,
      canNext: false,
      canPrev: false,
    }
  } catch (error) {
    if (requestId !== loadRequestId) return
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load devices.'
  } finally {
    if (requestId === loadRequestId) isLoading.value = false
  }
}

function openDeleteConfirmation(device: Device): void {
  devicePendingDelete.value = device
  deleteErrorMessage.value = ''
}

function closeDeleteConfirmation(): void {
  if (deletingDeviceId.value) return
  devicePendingDelete.value = null
  deleteErrorMessage.value = ''
}

async function deleteDevice(): Promise<void> {
  const device = devicePendingDelete.value
  if (!device || deletingDeviceId.value) return
  deletingDeviceId.value = device.id
  deleteErrorMessage.value = ''
  try {
    await apiRequest(`/devices/${encodeURIComponent(device.id)}`, { method: 'DELETE' })
    devicePendingDelete.value = null
    showNotice(`${device.name} was deleted.`)
    if (devices.value.length === 1 && page.value > 1) page.value -= 1
    else await loadDevices()
  } catch (error) {
    deleteErrorMessage.value =
      error instanceof Error ? error.message : 'Unable to delete this device.'
  } finally {
    deletingDeviceId.value = ''
  }
}

async function handleDeviceCreated(): Promise<void> {
  isAddDeviceOpen.value = false
  page.value = 1
  await loadDevices()
  showNotice('Device added successfully.')
}

watch(page, () => void loadDevices())
onMounted(() => {
  calculatePageLimit()
  void loadDevices()
  window.addEventListener('resize', recalculatePageLimit)
})
onBeforeUnmount(() => {
  unsubscribeDeviceEvents()
  window.removeEventListener('resize', recalculatePageLimit)
  window.clearTimeout(noticeTimeout)
})
</script>

<template>
  <WorkspaceLayout>
    <div class="devices-page">
      <div class="devices-heading">
        <div class="heading-copy">
          <div class="heading-title">
            <h2>Device list</h2>
            <span class="device-count">{{ pageInfo.totalItem }}</span>
          </div>
          <p>View connection status and manage your devices.</p>
        </div>
        <button class="add-device-button" type="button" @click="isAddDeviceOpen = true">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
          Add device
        </button>
      </div>

      <section ref="deviceListElement" class="device-list" aria-label="Device list">
        <p v-if="errorMessage" ref="errorMessageElement" class="error-message" role="alert">
          {{ errorMessage }}
        </p>
        <div class="table-scroll" :style="{ height: `${tableHeight}px` }" :aria-busy="isLoading">
          <table>
            <thead ref="tableHeaderElement">
              <tr>
                <th scope="col">Device name</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions-heading">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="device in devices"
                :key="device.id"
                class="clickable-row"
                tabindex="0"
                :aria-label="`Open details for ${device.name}`"
                @click="openDevice(device)"
                @keydown.enter="openDevice(device)"
                @keydown.space.prevent="openDevice(device)"
              >
                <td>
                  <div class="device-name">
                    <span class="device-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path
                          d="M12 9.5v2.7m0 0H5.5c-.8 0-1.5.7-1.5 1.5v3.8c0 .8.7 1.5 1.5 1.5h13c.8 0 1.5-.7 1.5-1.5v-3.8c0-.8-.7-1.5-1.5-1.5H12Zm3.1-4.3c-.8-.7-1.9-1.1-3.1-1.1s-2.3.4-3.1 1.1m7.1-2.8c-1.1-1-2.5-1.5-4-1.5s-2.9.5-4 1.5M7.2 16.3h.01m3.3 0h.01"
                        />
                      </svg>
                    </span>
                    <span class="device-name-text">{{ device.name }}</span>
                  </div>
                </td>
                <td>
                  <span
                    class="status-pill"
                    :class="device.status.toLowerCase() === 'online' ? 'is-online' : 'is-offline'"
                  >
                    <i aria-hidden="true"></i>
                    {{ device.status.toLowerCase() === 'online' ? 'Online' : 'Offline' }}
                  </span>
                </td>
                <td>
                  <div class="row-actions">
                    <button
                      class="action-button"
                      type="button"
                      :aria-label="`Edit ${device.name}`"
                      title="View device details"
                      @click.stop="openDevice(device)"
                      @keydown.stop
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path
                          d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z"
                        />
                      </svg>
                    </button>
                    <button
                      class="action-button"
                      type="button"
                      :aria-label="`Delete ${device.name}`"
                      title="Delete device"
                      :disabled="deletingDeviceId === device.id"
                      @click.stop="openDeleteConfirmation(device)"
                      @keydown.stop
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M4.5 6h11M8 6V4.5h4V6m2.5 0-.7 10H6.2L5.5 6m3 3v4m3-4v4" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="!isLoading && devices.length === 0">
                <td colspan="3">
                  <div class="empty-state">
                    <span class="empty-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path
                          d="M12 9.5v2.7m0 0H5.5c-.8 0-1.5.7-1.5 1.5v3.8c0 .8.7 1.5 1.5 1.5h13c.8 0 1.5-.7 1.5-1.5v-3.8c0-.8-.7-1.5-1.5-1.5H12Zm3.1-4.3c-.8-.7-1.9-1.1-3.1-1.1s-2.3.4-3.1 1.1m7.1-2.8c-1.1-1-2.5-1.5-4-1.5s-2.9.5-4 1.5"
                        />
                      </svg>
                    </span>
                    <strong>No devices yet</strong>
                    <p>Devices connected to your workspace will appear here.</p>
                  </div>
                </td>
              </tr>
              <tr v-if="isLoading && devices.length === 0">
                <td colspan="3">
                  <div class="loading-state"><span class="spinner"></span>Loading devices…</div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer ref="listFooterElement" class="list-footer">
          <span class="range-label"
            >Showing {{ rangeStart }}–{{ rangeEnd }} of {{ pageInfo.totalItem }} devices</span
          >
          <nav class="pagination" aria-label="Device list pages">
            <button
              class="pagination-button pagination-previous"
              type="button"
              :disabled="!pageInfo.canPrev || isLoading"
              @click="page = Math.max(1, page - 1)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3-5 5 5 5" /></svg>
              Previous
            </button>
            <button
              v-for="pageNumber in pageNumbers"
              :key="pageNumber"
              class="pagination-button page-number"
              :class="{ 'is-current': pageNumber === pageInfo.page }"
              type="button"
              :aria-current="pageNumber === pageInfo.page ? 'page' : undefined"
              :aria-label="`Page ${pageNumber}`"
              :disabled="isLoading"
              @click="page = pageNumber"
            >
              {{ pageNumber }}
            </button>
            <button
              class="pagination-button pagination-next"
              type="button"
              :disabled="!pageInfo.canNext || isLoading"
              @click="page = page + 1"
            >
              Next
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
            </button>
          </nav>
        </footer>
      </section>
    </div>
    <div v-if="notice" class="toast-message" role="status">{{ notice }}</div>
    <BaseModal
      v-if="devicePendingDelete"
      title="Delete device"
      labelled-by="delete-device-title"
      panel-class="delete-device-modal"
      :panel-style="{ borderRadius: '12px', overflow: 'hidden' }"
      @close="closeDeleteConfirmation"
    >
      <div class="delete-dialog-content">
        <span class="delete-dialog-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path
              d="M12 8v5m0 3h.01M10.3 3.9 2.8 17.1A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z"
            />
          </svg>
        </span>
        <div class="delete-dialog-copy">
          <h2 id="delete-device-title">Delete this device?</h2>
          <p>
            You’re about to delete <strong>{{ devicePendingDelete.name }}</strong
            >. This action cannot be undone.
          </p>
        </div>
      </div>
      <p v-if="deleteErrorMessage" class="delete-error-message" role="alert">
        {{ deleteErrorMessage }}
      </p>
      <footer class="delete-dialog-actions">
        <button
          class="delete-cancel-button"
          type="button"
          :disabled="Boolean(deletingDeviceId)"
          @click="closeDeleteConfirmation"
        >
          Cancel
        </button>
        <button
          class="delete-confirm-button"
          type="button"
          :disabled="Boolean(deletingDeviceId)"
          @click="deleteDevice"
        >
          <span v-if="deletingDeviceId" class="delete-button-spinner" aria-hidden="true"></span>
          {{ deletingDeviceId ? 'Deleting…' : 'Delete device' }}
        </button>
      </footer>
    </BaseModal>
    <AddDeviceModal
      v-if="isAddDeviceOpen"
      @close="isAddDeviceOpen = false"
      @created="handleDeviceCreated"
    />
    <DeviceGeneralModal
      v-if="selectedDeviceId"
      :key="selectedDeviceId"
      :device-id="selectedDeviceId"
      @close="selectedDeviceId = ''"
      @saved="
        (updatedDevice) => {
          const listDevice = devices.find((item) => item.id === updatedDevice.id)
          if (listDevice) listDevice.name = updatedDevice.name
          showNotice('Device changes saved.')
        }
      "
    />
  </WorkspaceLayout>
</template>

<style scoped>
.devices-page {
  display: flex;
  height: calc(100vh - 240px);
  min-height: 360px;
  flex-direction: column;
}
.devices-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 40px;
}
.heading-copy > p {
  margin: 8px 0 0;
  color: #727787;
  font-size: 14px;
}
.heading-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.heading-title h2 {
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.3px;
}
.device-count {
  display: inline-grid;
  min-width: 24px;
  height: 24px;
  place-items: center;
  padding: 0 7px;
  border-radius: 12px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
  font-weight: 600;
}
.add-device-button {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 15px;
  border: 1px solid #4f46c7;
  border-radius: 8px;
  background: #4f46c7;
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    box-shadow 140ms ease;
}
.add-device-button:hover {
  background: #433bb6;
}
.add-device-button:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
.add-device-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.8;
}
.device-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.table-scroll {
  box-sizing: border-box;
  flex: 0 0 auto;
  overflow-x: auto;
  overflow-y: hidden;
  border: 1px solid #dde0e7;
  border-radius: 8px;
  background: #fff;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
thead {
  background: #f7f8ff;
}
th {
  height: 47px;
  padding: 0 23px;
  color: #727787;
  font-size: 12px;
  font-weight: 400;
}
th:first-child,
td:first-child {
  width: 58%;
}
th:nth-child(2),
td:nth-child(2) {
  width: 26%;
}
th.actions-heading,
td:last-child {
  width: 16%;
  text-align: right;
}
td {
  height: 71px;
  padding: 0 23px;
  border-top: 1px solid #edeef3;
  color: #202233;
  font-size: 14px;
}
.placeholder-row td {
  border-top-color: #f3f4f8;
}
.clickable-row {
  cursor: pointer;
}
.clickable-row:hover {
  background: #fbfbff;
}
.clickable-row:focus-visible {
  outline: 2px solid rgb(79 70 199 / 40%);
  outline-offset: -2px;
}
.device-name {
  display: flex;
  align-items: center;
  gap: 14px;
}
.device-icon,
.empty-icon {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
}
.device-icon svg,
.empty-icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.device-name-text {
  font-weight: 500;
}
.status-pill {
  display: inline-flex;
  min-height: 25px;
  align-items: center;
  gap: 7px;
  padding: 0 11px;
  border-radius: 13px;
  font-size: 12px;
}
.status-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #727787;
}
.status-pill.is-online {
  background: #edf8f2;
  color: #23845b;
}
.status-pill.is-online i {
  background: #23845b;
}
.status-pill.is-offline {
  background: #f3f4f7;
  color: #727787;
}
.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 18px;
}
.action-button {
  display: grid;
  width: 26px;
  height: 30px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.action-button:hover:not(:disabled) {
  color: #4f46c7;
}
.action-button:disabled {
  cursor: wait;
  opacity: 0.5;
}
.action-button svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.list-footer {
  display: flex;
  min-height: 30px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: auto;
  padding-top: 32px;
  border-top: 1px solid #edeef3;
  color: #727787;
  font-size: 13px;
}
.pagination {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pagination-button {
  display: inline-flex;
  min-width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 0 11px;
  border: 1px solid #edeef3;
  border-radius: 8px;
  background: #fff;
  color: #727787;
  font-size: 13px;
}
button.pagination-button {
  cursor: pointer;
}
.pagination-button:not(:disabled):hover {
  border-color: #c9c6ef;
  color: #4f46c7;
}
.pagination-button:disabled {
  color: #b5b9c5;
  cursor: not-allowed;
}
.pagination-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.page-number {
  border-color: transparent;
  background: transparent;
}
.page-number.is-current {
  background: #f0effb;
  color: #4f46c7;
  font-weight: 600;
}
.error-message {
  margin: 0 0 12px;
  color: #b42318;
  font-size: 13px;
}
.empty-state,
.loading-state {
  display: flex;
  min-height: 160px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  text-align: center;
}
.empty-state strong {
  color: #202233;
  font-size: 14px;
}
.empty-state p {
  margin: 0;
  font-size: 12px;
}
.empty-icon {
  width: 36px;
  height: 36px;
}
.loading-state {
  min-height: 88px;
  flex-direction: row;
  font-size: 13px;
}
.spinner {
  width: 17px;
  height: 17px;
  border: 2px solid #e4e3f3;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}
.toast-message {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 10;
  padding: 12px 16px;
  border: 1px solid #e6e5f4;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 24px rgb(34 39 61 / 12%);
  color: #34364a;
  font-size: 13px;
}
:deep(.delete-device-modal) {
  width: min(100%, 560px);
  border-radius: 12px;
  overflow: hidden;
}
.delete-dialog-content {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 28px 28px 0;
}
.delete-dialog-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
  background: #fff1f0;
  color: #c9372c;
}
.delete-dialog-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.delete-dialog-copy h2 {
  margin: 1px 0 8px;
  color: #202233;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.25px;
}
.delete-dialog-copy p {
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.delete-dialog-copy strong {
  color: #34364a;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.delete-error-message {
  margin: 18px 0 0;
  padding: 10px 12px;
  border-radius: 7px;
  background: #fff4f2;
  color: #b42318;
  font-size: 13px;
  line-height: 1.5;
}
.delete-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin: 26px 0 0;
  padding: 18px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
  border-radius: 0 0 11px 11px;
}
.delete-cancel-button,
.delete-confirm-button {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 16px;
  border: 1px solid #dde0e7;
  border-radius: 8px;
  background: #fff;
  color: #34364a;
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    box-shadow 140ms ease;
}
.delete-cancel-button:hover:not(:disabled) {
  border-color: #c7cad4;
  background: #f8f8fb;
}
.delete-confirm-button {
  border-color: #c9372c;
  background: #c9372c;
  color: #fff;
}
.delete-confirm-button:hover:not(:disabled) {
  border-color: #ad2c23;
  background: #ad2c23;
}
.delete-cancel-button:focus-visible,
.delete-confirm-button:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
.delete-cancel-button:disabled,
.delete-confirm-button:disabled {
  cursor: wait;
  opacity: 0.65;
}
.delete-button-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgb(255 255 255 / 45%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 760px) {
  .devices-page {
    height: calc(100vh - 150px);
    min-height: 360px;
  }
  .devices-heading {
    margin-bottom: 20px;
  }
  th,
  td {
    padding-right: 14px;
    padding-left: 14px;
  }
  th:first-child,
  td:first-child {
    min-width: 190px;
  }
  th:nth-child(2),
  td:nth-child(2) {
    min-width: 120px;
  }
  th.actions-heading,
  td:last-child {
    min-width: 112px;
  }
}
@media (max-width: 520px) {
  .devices-heading {
    align-items: flex-start;
    flex-direction: column;
  }
  .list-footer {
    align-items: flex-start;
    flex-direction: column;
    padding-top: 26px;
  }
  .pagination {
    width: 100%;
    justify-content: space-between;
  }
  .pagination-previous,
  .pagination-next {
    min-width: 40px;
    font-size: 0;
  }
  .pagination-previous svg,
  .pagination-next svg {
    width: 18px;
    height: 18px;
  }
}
</style>
