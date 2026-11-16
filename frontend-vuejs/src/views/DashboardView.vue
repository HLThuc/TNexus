<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BaseModal from '@/components/base/BaseModal.vue'
import CreateDeviceOwnerSelect from '@/components/CreateDeviceOwnerSelect.vue'
import DashboardGrid from '@/components/dashboard/DashboardGrid.vue'
import CreateDashboardModal from '@/components/dashboard/CreateDashboardModal.vue'
import DashboardSelector from '@/components/dashboard/DashboardSelector.vue'
import WidgetConfigModal from '@/components/dashboard/WidgetConfigModal.vue'
import WidgetLibrary from '@/components/dashboard/WidgetLibrary.vue'
import CustomCodeEditor from '@/components/dashboard-editor/CustomCodeEditor.vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import { useDashboard } from '@/composables/useDashboard'
import { useCustomDashboard } from '@/composables/useCustomDashboard'
import { webSocketContextKey } from '@/composables/useWebSocket'
import { useWidgetData } from '@/composables/useWidgetData'
import {
  createDashboard as createDashboardRequest,
  deleteDashboard as deleteDashboardRequest,
} from '@/services/dashboards'
import { getAllUsers, getCurrentUser } from '@/services/users'
import type { DashboardEditorMode } from '@/types/dashboardEditor'
import {
  WIDGET_LIBRARY,
  widgetKey,
  type DashboardSummary,
  type DashboardWidget,
  type WidgetType,
} from '@/types/dashboard'
import type { UserProfile } from '@/types/user'

const {
  dashboard,
  dashboards,
  dashboardKeyword,
  widgets,
  devices,
  gridLayout,
  gridInstance,
  isLoading,
  isSaving,
  isLoadingDashboardList,
  isLoadingMoreDashboards,
  hasMoreDashboards,
  isEditing,
  isPreviewing,
  isConfigOpen,
  selectedWidget,
  errorMessage,
  statusMessage,
  isEmpty,
  layoutFromWidgets,
  syncGridLayout,
  addWidget,
  addWidgetAt,
  removeWidget,
  beginEdit,
  cancelEdit,
  showPreview,
  backToEdit,
  loadDashboard,
  loadDashboardList,
  selectDashboard,
  saveDashboard,
  saveCustomDashboard,
  openConfig,
  closeConfig,
} = useDashboard()
const websocket = inject(webSocketContextKey)
if (!websocket) throw new Error('Dashboard WebSocket context is unavailable.')
const { currentValues, socketStatus, subscribeCustom } = websocket
const presetSubscriptionsEnabled = websocket.presetEnabled
watch(
  widgets,
  (value) => {
    websocket.widgets.value = value
  },
  { immediate: true, deep: true },
)
watch(websocket.errorMessage, (message) => {
  if (message) errorMessage.value = message
})
watch(errorMessage, (message) => {
  if (!message) websocket.errorMessage.value = ''
})
const { sendInputs, pendingPresses, toggleWidget, pressWidget, submitSendValue, loadWidgetValues } =
  useWidgetData(widgets, currentValues, isEditing, errorMessage, statusMessage)
const canvas = ref<HTMLElement | null>(null)
const { customHtml, customFrame, customPreviewSrcdoc, clearCustomSubscriptions } =
  useCustomDashboard(subscribeCustom)
const users = ref<UserProfile[]>([])
const currentUser = ref<UserProfile | null>(null)
const ownerProfile = ref<UserProfile | null>(null)
const selectedOwnerId = ref('')
const isDefaultDashboard = computed({
  get: () => dashboard.value?.isDefault ?? false,
  set: (isDefault: boolean) => {
    if (dashboard.value) dashboard.value.isDefault = isDefault
  },
})
const isLoadingOwners = ref(false)
const ownerError = ref('')
const usersLoaded = ref(false)
const isCreateModalOpen = ref(false)
const isCreatingDashboard = ref(false)
const isDeletingDashboard = ref(false)
const dashboardPendingDelete = ref<DashboardSummary | null>(null)
const dashboardDeleteError = ref('')
const createError = ref('')

async function loadOwnerUsers(): Promise<void> {
  if (usersLoaded.value || isLoadingOwners.value) return
  isLoadingOwners.value = true
  ownerError.value = ''
  try {
    const allUsers = await getAllUsers()
    for (const profile of [ownerProfile.value, currentUser.value]) {
      if (profile && !allUsers.some((user) => user.id === profile.id)) {
        allUsers.unshift(profile)
      }
    }
    users.value = allUsers
    usersLoaded.value = true
  } catch (error) {
    ownerError.value = error instanceof Error ? error.message : 'Unable to load owners.'
  } finally {
    isLoadingOwners.value = false
  }
}

async function changeDashboard(item: DashboardSummary): Promise<void> {
  await selectDashboard(item.id, loadWidgetValues)
}

function openCreateDashboard(): void {
  if (isPreviewing.value) return
  if (
    editingMode.value &&
    !window.confirm('Discard your unsaved changes and create a dashboard?')
  ) {
    return
  }
  if (editingMode.value) cancelCurrentEdit()
  createError.value = ''
  isCreateModalOpen.value = true
}

function searchDashboards(keyword: string): void {
  void loadDashboardList(keyword, false)
}

function loadMoreDashboards(): void {
  void loadDashboardList(dashboardKeyword.value, true)
}

async function createNewDashboard(payload: {
  name: string
  userId: string
  isCustom: boolean
}): Promise<void> {
  if (isCreatingDashboard.value) return
  isCreatingDashboard.value = true
  createError.value = ''
  try {
    const created = await createDashboardRequest({
      name: payload.name,
      userId: payload.userId,
      isCustom: payload.isCustom,
      isDefault: false,
    })
    if (!created?.id) throw new Error('The server did not return the new dashboard ID.')
    isCreateModalOpen.value = false
    await loadDashboardList('', false)
    await selectDashboard(created.id, loadWidgetValues)
    customHtml.value = dashboard.value?.customHtml ?? ''
  } catch (error) {
    createError.value = error instanceof Error ? error.message : 'Unable to create the dashboard.'
  } finally {
    isCreatingDashboard.value = false
  }
}

function openDashboardDeleteConfirmation(item: DashboardSummary): void {
  if (isDeletingDashboard.value) return
  dashboardPendingDelete.value = item
  dashboardDeleteError.value = ''
}

function closeDashboardDeleteConfirmation(): void {
  if (isDeletingDashboard.value) return
  dashboardPendingDelete.value = null
  dashboardDeleteError.value = ''
}

async function removeDashboard(): Promise<void> {
  const item = dashboardPendingDelete.value
  if (!item || isDeletingDashboard.value) return
  isDeletingDashboard.value = true
  dashboardDeleteError.value = ''
  let didDelete = false
  try {
    await deleteDashboardRequest(item.id)
    didDelete = true
    dashboardPendingDelete.value = null
    const wasActive = dashboard.value?.id === item.id
    if (wasActive) {
      cancelCurrentEdit()
      editingMode.value = null
      customHtmlSnapshot = null
    }
    await loadDashboardList(wasActive ? '' : dashboardKeyword.value, false)
    if (wasActive) {
      const next = dashboards.value.find((candidate) => candidate.isDefault) ?? dashboards.value[0]
      if (next) await selectDashboard(next.id, loadWidgetValues)
      else {
        dashboard.value = null
        widgets.value = []
        gridLayout.value = []
        isPreviewing.value = false
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to delete the dashboard.'
    if (didDelete) errorMessage.value = message
    else dashboardDeleteError.value = message
  } finally {
    isDeletingDashboard.value = false
  }
}

watch(
  dashboard,
  (value) => {
    customHtml.value = value?.customHtml ?? ''
    selectedOwnerId.value = value?.userId ?? ''
    ownerProfile.value = value?.user ?? null
    if (value?.user && !users.value.some((user) => user.id === value.user?.id)) {
      users.value.unshift(value.user)
    }
  },
  { immediate: true },
)
const editingMode = ref<DashboardEditorMode | null>(null)
const previewMode = ref<DashboardEditorMode>('preset')
const currentMode = computed<DashboardEditorMode>(
  () =>
    editingMode.value ??
    (isPreviewing.value ? previewMode.value : dashboard.value?.isCustom ? 'custom' : 'preset'),
)
watch(
  currentMode,
  (mode) => {
    presetSubscriptionsEnabled.value = mode === 'preset'
  },
  { immediate: true },
)
let suppressWidgetClick = false
let ownerIdSnapshot = ''
let dashboardNameSnapshot: string | null = null

function startEditing(): void {
  isPreviewing.value = false
  ownerIdSnapshot = selectedOwnerId.value
  dashboardNameSnapshot = dashboard.value?.name ?? null
  if (currentMode.value === 'custom') {
    editingMode.value = 'custom'
    customHtmlSnapshot = customHtml.value
    statusMessage.value = ''
    errorMessage.value = ''
  } else {
    beginEdit()
    editingMode.value = 'preset'
  }
}

function switchEditingMode(): void {
  if (editingMode.value === 'custom') {
    if (!isEditing.value) {
      beginEdit()
      void loadWidgetValues()
    }
    editingMode.value = 'preset'
    return
  }
  if (customHtmlSnapshot === null) customHtmlSnapshot = customHtml.value
  editingMode.value = 'custom'
  statusMessage.value = ''
}

function showCurrentPreview(): void {
  if (editingMode.value === 'preset') {
    previewMode.value = 'preset'
    showPreview()
  } else {
    previewMode.value = 'custom'
    isPreviewing.value = true
  }
  editingMode.value = null
}

function returnToEdit(): void {
  isPreviewing.value = false
  editingMode.value = previewMode.value
  if (previewMode.value === 'preset') backToEdit()
}

async function saveCurrentDashboard(): Promise<void> {
  if (dashboard.value) dashboard.value.userId = selectedOwnerId.value || dashboard.value.userId
  if (editingMode.value === 'custom') {
    await saveCustomDashboard(customHtml.value)
  } else {
    await saveDashboard()
  }
  if (!errorMessage.value) {
    editingMode.value = null
    customHtmlSnapshot = null
    ownerIdSnapshot = selectedOwnerId.value
    dashboardNameSnapshot = null
    await loadDashboardList(dashboardKeyword.value, false)
  }
}

function cancelCurrentEdit(): void {
  if (editingMode.value === 'preset') cancelEdit()
  else if (isEditing.value) cancelEdit()
  if (customHtmlSnapshot !== null) customHtml.value = customHtmlSnapshot
  if (dashboard.value) dashboard.value.userId = ownerIdSnapshot
  if (dashboard.value && dashboardNameSnapshot !== null) {
    dashboard.value.name = dashboardNameSnapshot
  }
  selectedOwnerId.value = ownerIdSnapshot
  editingMode.value = null
  customHtmlSnapshot = null
  dashboardNameSnapshot = null
}

function startLibraryDrag(event: DragEvent, type: WidgetType): void {
  event.dataTransfer?.setData('application/tnexus-new-widget', type)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function dropPosition(event: DragEvent): { x: number; y: number } {
  const bounds = canvas.value?.getBoundingClientRect()
  if (!bounds || !canvas.value) return { x: 0, y: 0 }
  const styles = window.getComputedStyle(canvas.value)
  const paddingLeft = Number.parseFloat(styles.paddingLeft) || 0
  const paddingRight = Number.parseFloat(styles.paddingRight) || 0
  const paddingTop = Number.parseFloat(styles.paddingTop) || 0
  const columnWidth = (bounds.width - paddingLeft - paddingRight) / 12
  const rowStep = 124
  return {
    x: Math.max(
      0,
      Math.min(11, Math.floor((event.clientX - bounds.left - paddingLeft) / columnWidth)),
    ),
    y: Math.max(0, Math.floor((event.clientY - bounds.top - paddingTop) / rowStep)),
  }
}

function dropOnCanvas(event: DragEvent): void {
  if (editingMode.value !== 'preset') return
  const type = event.dataTransfer?.getData('application/tnexus-new-widget') as WidgetType
  const { x, y } = dropPosition(event)
  if (WIDGET_LIBRARY.some((item) => item.type === type)) addWidgetAt(type, x, y)
}

function handleWidgetClick(widget: DashboardWidget): void {
  if (suppressWidgetClick) {
    suppressWidgetClick = false
    return
  }
  if (editingMode.value !== 'preset' || isConfigOpen.value) return
  openConfig(widget)
}

function finishGridInteraction(): void {
  suppressWidgetClick = true
  window.setTimeout(() => {
    gridLayout.value = layoutFromWidgets()
    gridInstance.value += 1
  }, 0)
}

function finishGridResize(): void {
  suppressWidgetClick = true
  window.setTimeout(() => (suppressWidgetClick = false), 0)
}

let customHtmlSnapshot: string | null = null

onMounted(async () => {
  void getCurrentUser()
    .then((profile) => {
      currentUser.value = profile
      if (profile && !users.value.some((user) => user.id === profile.id))
        users.value.unshift(profile)
    })
    .catch(() => {
      // The dashboard remains usable if profile details are unavailable.
    })
  await loadDashboard(loadWidgetValues)
})

onBeforeUnmount(() => {
  websocket.widgets.value = []
  presetSubscriptionsEnabled.value = true
  clearCustomSubscriptions()
})

watch(
  () => currentMode.value === 'custom' && editingMode.value !== 'custom' && !isLoading.value,
  (isCustomPreviewActive) => {
    if (!isCustomPreviewActive) clearCustomSubscriptions()
  },
)
</script>

<template>
  <WorkspaceLayout>
    <template #header-title>
      <DashboardSelector
        :dashboards="dashboards"
        :model-value="dashboard?.id ?? ''"
        :active-name="dashboard?.name ?? ''"
        :disabled="Boolean(editingMode)"
        :is-loading="isLoadingDashboardList"
        :is-loading-more="isLoadingMoreDashboards"
        :has-more="hasMoreDashboards"
        @select="changeDashboard"
        @name-change="
          (name) => {
            if (dashboard) dashboard.name = name
          }
        "
        @search="searchDashboards"
        @load-more="loadMoreDashboards"
      />
    </template>

    <WidgetLibrary
      v-if="editingMode"
      :widgets="WIDGET_LIBRARY"
      :disabled="editingMode === 'custom'"
      @add="addWidget"
      @drag-start="startLibraryDrag"
    />

    <section
      class="dashboard-page"
      :class="{ 'dashboard-page--editing': editingMode }"
      aria-label="Dashboard workspace"
    >
      <header class="dashboard-overview">
        <div
          class="dashboard-owner-area"
          :class="{ 'dashboard-owner-area--editing': editingMode && dashboard }"
        >
          <span class="dashboard-owner-label">Owner:</span>
          <CreateDeviceOwnerSelect
            v-if="editingMode && dashboard"
            v-model="selectedOwnerId"
            :users="users"
            :is-loading="isLoadingOwners"
            :error="ownerError"
            :show-label="false"
            :show-admin-badge="false"
            menu-placement="below"
            :current-user-id="currentUser?.id"
            :wide-menu="true"
            hint=""
            id-prefix="dashboard-edit-owner"
            @request-users="loadOwnerUsers"
          />
          <div v-else-if="ownerProfile" class="dashboard-owner-profile">
            <span class="dashboard-owner-avatar" aria-hidden="true">
              {{ (ownerProfile.name || ownerProfile.email || 'U').slice(0, 1).toUpperCase() }}
            </span>
            <span class="dashboard-owner-copy">
              <strong>{{ ownerProfile.name || `User ${ownerProfile.id}` }}</strong>
              <small>{{ ownerProfile.email || '—' }}</small>
            </span>
          </div>
          <span v-else-if="dashboard" class="dashboard-owner-loading" role="status">
            Loading owner…
          </span>
        </div>

        <div class="dashboard-actions">
          <span v-if="statusMessage" class="save-notice" role="status">{{ statusMessage }}</span>
          <template v-if="editingMode">
            <button
              class="button button--primary"
              type="button"
              :disabled="isSaving"
              @click="saveCurrentDashboard"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 3.5h10l2 2v11H4z" />
                <path d="M7 3.5v5h6v-5M7 16v-4h6v4" />
              </svg>
              {{ isSaving ? 'Saving…' : 'Save' }}
            </button>
            <label
              v-if="dashboard"
              class="dashboard-default-toggle"
              :class="{ 'is-disabled': isSaving || isDeletingDashboard }"
            >
              <input
                v-model="isDefaultDashboard"
                type="checkbox"
                :disabled="isSaving || isDeletingDashboard"
                aria-label="Set this dashboard as default"
              />
              <span>Default</span>
            </label>
            <button
              v-if="dashboard"
              class="button button--delete"
              type="button"
              :disabled="isSaving || isDeletingDashboard"
              title="Delete this dashboard"
              @click="
                openDashboardDeleteConfirmation({
                  id: dashboard.id ?? '',
                  userId: dashboard.userId ?? '',
                  name: dashboard.name ?? 'this dashboard',
                  isDefault: dashboard.isDefault ?? false,
                })
              "
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 6h12M8 6V4h4v2m2 0-.6 10H6.6L6 6m2.5 3v4m3-4v4" />
              </svg>
              Delete
            </button>
            <button
              class="button button--cancel"
              type="button"
              :disabled="isSaving || isDeletingDashboard"
              @click="cancelCurrentEdit"
            >
              Cancel
            </button>
            <button class="button" type="button" @click="switchEditingMode">
              {{ editingMode === 'custom' ? 'Preset' : 'Custom' }}
            </button>
            <button class="button button--preview" type="button" @click="showCurrentPreview">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z" />
                <circle cx="10" cy="10" r="2" />
              </svg>
              Preview
            </button>
          </template>
          <button
            v-else-if="dashboard"
            class="button"
            type="button"
            :disabled="isLoading"
            @click="isPreviewing ? returnToEdit() : startEditing()"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M11.5 4.5H5.25A1.25 1.25 0 0 0 4 5.75v9A1.25 1.25 0 0 0 5.25 16h9a1.25 1.25 0 0 0 1.25-1.25V8.5"
              />
              <path d="m9 11 1.25-.25 5.8-5.8a1.06 1.06 0 0 0-1.5-1.5l-5.8 5.8L8.5 10.5 9 11Z" />
            </svg>
            {{ isPreviewing ? 'Back to Edit' : 'Edit' }}
          </button>
          <button
            v-if="!editingMode"
            class="button button--primary"
            type="button"
            :disabled="isLoading || isPreviewing"
            @click="openCreateDashboard"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
            Create New
          </button>
          <span
            v-if="dashboard && currentMode !== 'custom'"
            class="connection-status"
            :class="`connection-status--${socketStatus}`"
            aria-label="WebSocket status"
          >
            {{
              socketStatus === 'connected'
                ? 'Live'
                : socketStatus === 'connecting'
                  ? 'Connecting'
                  : 'Offline'
            }}
          </span>
        </div>
      </header>

      <div v-if="errorMessage" class="dashboard-alert" role="alert">
        <span>{{ errorMessage }}</span>
        <button type="button" aria-label="Dismiss message" @click="errorMessage = ''">×</button>
      </div>
      <div
        ref="canvas"
        class="dashboard-canvas"
        :class="{
          'dashboard-canvas--editing': editingMode === 'preset',
          'dashboard-canvas--empty': currentMode === 'preset' && (isEmpty || isLoading),
          'dashboard-canvas--custom-editor': editingMode === 'custom',
        }"
        @dragover.prevent
        @drop.prevent="dropOnCanvas"
      >
        <div v-if="isLoading" class="loading-state" role="status">Loading dashboard…</div>
        <div v-else-if="!dashboard" class="empty-state dashboard-empty-state">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4" width="6" height="6" rx="1.5" />
              <rect x="14" y="4" width="6" height="6" rx="1.5" />
              <rect x="4" y="14" width="6" height="6" rx="1.5" />
              <rect x="14" y="14" width="6" height="6" rx="1.5" />
            </svg>
          </span>
          <h3>No dashboards yet</h3>
          <p>Create a dashboard to start monitoring your devices and telemetry.</p>
          <button
            class="button button--primary"
            type="button"
            :disabled="isPreviewing"
            @click="openCreateDashboard"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
            Create New
          </button>
        </div>
        <CustomCodeEditor v-else-if="editingMode === 'custom'" v-model="customHtml" />
        <div
          v-else-if="currentMode === 'custom' && !customHtml.trim()"
          class="empty-state custom-empty-state"
        >
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
              <path d="m7 9 2 2-2 2m4 0h3" />
            </svg>
          </span>
          <h3>Your custom dashboard is empty</h3>
          <p>Add HTML in the custom editor to render your dashboard here.</p>
          <button class="button button--primary" type="button" @click="startEditing">
            Edit Custom
          </button>
        </div>
        <iframe
          v-else-if="currentMode === 'custom'"
          ref="customFrame"
          class="custom-dashboard-preview"
          :srcdoc="customPreviewSrcdoc"
          sandbox="allow-scripts"
          title="Custom dashboard preview"
        ></iframe>
        <div v-else-if="isEmpty" class="empty-state">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4" width="6" height="6" rx="1.5" />
              <rect x="14" y="4" width="6" height="6" rx="1.5" />
              <rect x="4" y="14" width="6" height="6" rx="1.5" />
              <rect x="14" y="14" width="6" height="6" rx="1.5" />
            </svg>
          </span>
          <h3>
            {{
              editingMode === 'preset'
                ? 'Drop widgets to build your dashboard'
                : 'Custom Widgets Grid Area'
            }}
          </h3>
          <p>
            {{
              editingMode === 'preset'
                ? 'Choose a widget from the library or drag it here. Configure each widget before saving.'
                : 'Use the Edit button on the top right to customize grid layouts and add device widgets.'
            }}
          </p>
        </div>
        <DashboardGrid
          v-else
          :widgets="widgets"
          :layout="gridLayout"
          :grid-instance="gridInstance"
          :is-editing="editingMode === 'preset'"
          :is-config-open="isConfigOpen"
          :current-values="currentValues"
          :pending-presses="pendingPresses"
          :send-inputs="sendInputs"
          @layout-updated="syncGridLayout"
          @resize="(widget, height, width) => (widget.layout = { ...widget.layout, width, height })"
          @move="suppressWidgetClick = true"
          @moved="finishGridInteraction"
          @resized="finishGridResize"
          @widget-click="handleWidgetClick"
          @widget-pointer-down="suppressWidgetClick = false"
          @remove="removeWidget"
          @toggle="(widget, value) => toggleWidget(widget, value)"
          @press="pressWidget"
          @submit-send-value="submitSendValue"
          @send-input="(widget, value) => (sendInputs[widgetKey(widget)] = value)"
        />
      </div>

      <WidgetConfigModal
        v-if="editingMode === 'preset' && isConfigOpen && selectedWidget"
        :widget="selectedWidget"
        :devices="devices"
        @close="closeConfig"
        @save="closeConfig"
      />

      <CreateDashboardModal
        v-if="isCreateModalOpen"
        :owners="users"
        :current-user-id="currentUser?.id ?? ''"
        :is-loading-owners="isLoadingOwners"
        :owner-error="ownerError"
        :is-saving="isCreatingDashboard"
        :error="createError"
        @close="isCreateModalOpen = false"
        @request-owners="loadOwnerUsers"
        @create="createNewDashboard"
      />
      <BaseModal
        v-if="dashboardPendingDelete"
        title="Delete dashboard"
        labelled-by="delete-dashboard-title"
        panel-class="dashboard-delete-modal"
        :panel-style="{ borderRadius: '12px', overflow: 'hidden' }"
        @close="closeDashboardDeleteConfirmation"
      >
        <div class="dashboard-delete-content">
          <span class="dashboard-delete-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M12 8v5m0 3h.01M10.3 3.9 2.8 17.1A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z"
              />
            </svg>
          </span>
          <div class="dashboard-delete-copy">
            <h2 id="delete-dashboard-title">Delete this dashboard?</h2>
            <p>
              You’re about to delete <strong>{{ dashboardPendingDelete.name }}</strong
              >. This action cannot be undone.
            </p>
          </div>
        </div>
        <p v-if="dashboardDeleteError" class="dashboard-delete-error" role="alert">
          {{ dashboardDeleteError }}
        </p>
        <footer class="dashboard-delete-actions">
          <button
            class="dashboard-delete-cancel"
            type="button"
            :disabled="isDeletingDashboard"
            @click="closeDashboardDeleteConfirmation"
          >
            Cancel
          </button>
          <button
            class="dashboard-delete-confirm"
            type="button"
            :disabled="isDeletingDashboard"
            @click="removeDashboard"
          >
            {{ isDeletingDashboard ? 'Deleting…' : 'Delete dashboard' }}
          </button>
        </footer>
      </BaseModal>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  min-height: calc(100vh - 88px);
  flex-direction: column;
}
.dashboard-overview {
  display: flex;
  height: 100px;
  min-height: 100px;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px 18px 32px;
  box-sizing: border-box;
  background: #f7f8ff;
}
.dashboard-overview :deep(.create-owner-field) {
  margin-top: 0;
}
.dashboard-owner-area {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
}
.dashboard-owner-label {
  color: #20283a;
  font-size: 13px;
  white-space: nowrap;
}
.dashboard-owner-profile {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
}
.dashboard-owner-avatar {
  display: grid;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #eeedff;
  color: #5147d9;
  font-size: 12px;
  font-weight: 700;
}
.dashboard-owner-copy {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.dashboard-owner-copy strong,
.dashboard-owner-copy small {
  overflow: hidden;
  max-width: 240px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dashboard-owner-copy strong {
  color: #20283a;
  font-size: 12px;
  font-weight: 600;
}
.dashboard-owner-copy small,
.dashboard-owner-loading {
  color: #788197;
  font-size: 10px;
}
.dashboard-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 10px;
}
.dashboard-page :deep(.button) {
  display: inline-flex;
  min-width: 88px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}
.dashboard-page :deep(.button:hover:not(:disabled)) {
  border-color: #c7c9ed;
  color: #4f46c7;
}
.dashboard-page :deep(.button:disabled) {
  cursor: not-allowed;
  opacity: 0.55;
}
.dashboard-page :deep(.button svg) {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dashboard-page :deep(.button--primary) {
  border-color: #4f46e5;
  background: #4f46e5;
  color: #fff;
}
.dashboard-page :deep(.dashboard-actions .button--primary) {
  border-color: #6558ed;
  background: #6558ed;
}
.dashboard-page :deep(.button--primary:hover:not(:disabled)) {
  border-color: #4338ca;
  background: #4338ca;
  color: #fff;
}
.dashboard-page :deep(.button--cancel) {
  border-color: #f0d7d5;
  color: #b42318;
}
.dashboard-page :deep(.button--cancel:hover:not(:disabled)) {
  border-color: #e7aaa5;
  background: #fff7f6;
  color: #b42318;
}
.dashboard-page :deep(.button--delete) {
  border-color: #f0d7d5;
  color: #b42318;
}
.dashboard-page :deep(.button--delete:hover:not(:disabled)) {
  border-color: #e7aaa5;
  background: #fff7f6;
  color: #b42318;
}
:deep(.dashboard-delete-modal) {
  width: min(100%, 560px);
  overflow: hidden;
  border-radius: 12px;
}
.dashboard-delete-content {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 28px 28px 0;
}
.dashboard-delete-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
  background: #fff1f0;
  color: #c9372c;
}
.dashboard-delete-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.dashboard-delete-copy h2 {
  margin: 1px 0 8px;
  color: #202233;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.25px;
}
.dashboard-delete-copy p {
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.dashboard-delete-copy strong {
  color: #34364a;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.dashboard-delete-error {
  margin: 18px 28px 0;
  padding: 10px 12px;
  border-radius: 7px;
  background: #fff4f2;
  color: #b42318;
  font-size: 13px;
  line-height: 1.5;
}
.dashboard-delete-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
  padding: 18px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.dashboard-delete-cancel,
.dashboard-delete-confirm {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  border: 1px solid #dde0e7;
  border-radius: 8px;
  background: #fff;
  color: #34364a;
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
}
.dashboard-delete-cancel:hover:not(:disabled) {
  border-color: #c7cad4;
  background: #f8f8fb;
}
.dashboard-delete-confirm {
  border-color: #c9372c;
  background: #c9372c;
  color: #fff;
}
.dashboard-delete-confirm:hover:not(:disabled) {
  border-color: #ad2c23;
  background: #ad2c23;
}
.dashboard-delete-cancel:focus-visible,
.dashboard-delete-confirm:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
.dashboard-delete-cancel:disabled,
.dashboard-delete-confirm:disabled {
  cursor: wait;
  opacity: 0.65;
}
.dashboard-default-toggle {
  display: inline-flex;
  min-width: 88px;
  height: 34px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}
.dashboard-default-toggle input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: #6558ed;
  cursor: pointer;
}
.dashboard-default-toggle.is-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.dashboard-default-toggle input:disabled {
  cursor: not-allowed;
}
.save-notice {
  max-width: 230px;
  color: #13865e;
  font-size: 11px;
}
.connection-status {
  color: #98a1b1;
  font-size: 10px;
}
.connection-status--connected {
  color: #13865e;
}
.connection-status--connecting {
  color: #b7791f;
}
.dashboard-canvas {
  position: relative;
  display: flex;
  min-height: 420px;
  flex: 1;
  padding: 30px 22px;
  background: #fff;
}
.dashboard-canvas--custom-editor {
  min-height: 420px;
  padding: 0;
  overflow: hidden;
}
.dashboard-canvas--custom-editor :deep(.custom-editor) {
  border-radius: 14px 14px 0 0;
}
.custom-dashboard-preview {
  display: block;
  width: 100%;
  min-height: 420px;
  flex: 1;
  border: 0;
  background: #fff;
}
.dashboard-canvas--editing {
  outline: 2px dashed transparent;
  outline-offset: -10px;
  transition: outline-color 0.15s;
}
.dashboard-canvas--editing:focus-within,
.dashboard-canvas--editing:hover {
  outline-color: #e4e3fa;
}
.dashboard-canvas--empty {
  align-items: center;
  justify-content: center;
}
.dashboard-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  padding: 10px 24px;
  background: #fff3f1;
  color: #b42318;
  font-size: 12px;
}
.dashboard-alert button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 20px;
}
.loading-state {
  color: #71809c;
  font-size: 13px;
}
.empty-state {
  display: flex;
  width: min(100%, 390px);
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.dashboard-empty-state {
  margin: auto;
}
.custom-empty-state {
  margin: auto;
}
.empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 9px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
.empty-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.empty-state h3 {
  max-width: 250px;
  margin: 0 0 7px;
  color: #253047;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}
.empty-state p {
  max-width: 390px;
  margin: 0;
  color: #71809c;
  font-size: 12px;
  line-height: 1.5;
}
.dashboard-page :deep(.remove-widget:focus-visible),
.dashboard-page :deep(.button:focus-visible) {
  outline: 3px solid rgb(79 70 199 / 24%);
  outline-offset: 2px;
}
@media (max-width: 980px) {
  .dashboard-actions {
    gap: 6px;
  }
  .dashboard-page :deep(.dashboard-actions .button) {
    min-width: 70px;
    padding: 0 8px;
  }
  .dashboard-overview {
    align-items: center;
  }
  .save-notice {
    max-width: none;
  }
}
@media (max-width: 760px) {
  .dashboard-page--editing {
    padding-bottom: calc(163px + env(safe-area-inset-bottom, 0px));
  }
}
@media (max-width: 620px) {
  .dashboard-overview {
    height: auto;
    min-height: 0;
    align-items: stretch;
    flex-direction: column;
    gap: 12px;
    padding: 16px 18px;
  }
  .dashboard-actions {
    display: grid;
    width: 100%;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .dashboard-page :deep(.dashboard-actions .button) {
    width: 100%;
    min-width: 0;
    height: 40px;
    padding: 0 8px;
  }
  .dashboard-default-toggle {
    width: 100%;
    min-width: 0;
    height: 40px;
    padding: 0 8px;
  }
  .connection-status {
    display: none;
  }
  .save-notice {
    grid-column: 1 / -1;
  }
  .dashboard-owner-area {
    width: 100%;
    align-items: flex-start;
  }
  .dashboard-owner-area--editing {
    align-items: stretch;
    flex-direction: column;
    gap: 6px;
  }
  .dashboard-owner-area--editing :deep(.create-owner-field) {
    width: 100%;
  }
  .dashboard-owner-area--editing :deep(.create-owner-menu--wide) {
    right: -1px;
    left: -1px;
    width: auto;
    min-width: 0;
  }
  .dashboard-canvas {
    padding: 20px 14px;
    overflow-x: auto;
  }
  .dashboard-canvas--custom-editor {
    padding: 0;
    overflow: hidden;
  }
}
</style>
