<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { apiRequest, unwrapData, type ApiResponse } from '@/services/api'

const props = defineProps<{ eventRevision: number }>()

type NotificationEvent = {
  id: string
  isRead: boolean
  type: string
  status?: string
  message: string
  detail?: unknown
  timestamp: string
}

type NotificationListResponse = ApiResponse<NotificationEvent[]> & {
  count?: number
  finalEventId?: string
}

const menu = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const unreadCount = ref(0)
const notifications = ref<NotificationEvent[]>([])
const expandedId = ref<string | null>(null)
const finalEventId = ref<string | null>(null)
const isLoading = ref(false)
const isMarkingAll = ref(false)
const errorMessage = ref('')
const markingIds = ref(new Set<string>())

const badgeText = computed(() => (unreadCount.value >= 100 ? '99+' : String(unreadCount.value)))

function handleDocumentPointerDown(event: PointerEvent): void {
  if (event.target instanceof Node && !menu.value?.contains(event.target)) isOpen.value = false
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') isOpen.value = false
}

async function refreshUnreadCount(): Promise<void> {
  try {
    const response = await apiRequest<{ count: number }>('/notifications/count?filter=NOT_READ')
    unreadCount.value = Number(unwrapData(response)?.count ?? 0)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load notifications.'
  }
}

async function loadNotifications(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = (await apiRequest<NotificationEvent[]>(
      '/notifications?filter=NOT_READ&limit=30&lastId=0',
    )) as NotificationListResponse
    notifications.value = unwrapData(response) || []
    finalEventId.value = response.finalEventId || notifications.value.at(-1)?.id || null
    expandedId.value = null
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load notifications.'
  } finally {
    isLoading.value = false
  }
}

async function toggleMenu(): Promise<void> {
  isOpen.value = !isOpen.value
  if (isOpen.value) await loadNotifications()
}

function eventTone(type: string): string {
  switch (type) {
    case 'DEVICE_ONLINE':
      return 'online'
    case 'DEVICE_OFFLINE':
      return 'offline'
    case 'RULE_TRIGGERED':
      return 'rule'
    case 'ALARM_RAISED':
      return 'alarm'
    default:
      return 'user'
  }
}

function eventLabel(type: string): string {
  return type.replaceAll('_', ' ')
}

function timestampLabel(timestamp: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000))
  if (elapsedMinutes < 1) return 'Just now'
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`
  const elapsedHours = Math.floor(elapsedMinutes / 60)
  if (elapsedHours < 24) return `${elapsedHours}h ago`
  if (elapsedHours < 48) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function detailLines(detail: unknown): string[] {
  let value = detail
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown
    } catch {
      return value ? [String(value)] : []
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value).map(([key, item]) => {
    const rendered =
      item === null ? 'null' : typeof item === 'object' ? JSON.stringify(item) : String(item)
    return `${key}: ${rendered}`
  })
}

async function toggleNotification(notification: NotificationEvent): Promise<void> {
  if (expandedId.value === notification.id) {
    expandedId.value = null
    return
  }

  expandedId.value = notification.id
  if (notification.isRead || markingIds.value.has(notification.id)) return

  markingIds.value = new Set(markingIds.value).add(notification.id)
  try {
    await apiRequest(`/notifications/${encodeURIComponent(notification.id)}`, { method: 'PATCH' })
    notification.isRead = true
    unreadCount.value = Math.max(0, unreadCount.value - 1)
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Unable to mark this notification as read.'
  } finally {
    const next = new Set(markingIds.value)
    next.delete(notification.id)
    markingIds.value = next
  }
}

async function markAllAsRead(): Promise<void> {
  if (!finalEventId.value || isMarkingAll.value) return
  isMarkingAll.value = true
  errorMessage.value = ''
  try {
    await apiRequest('/notifications/read-pointer', {
      method: 'POST',
      body: JSON.stringify({ uptoId: finalEventId.value }),
    })
    unreadCount.value = 0
    notifications.value = []
    expandedId.value = null
    finalEventId.value = null
    isOpen.value = false
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Unable to mark notifications as read.'
  } finally {
    isMarkingAll.value = false
  }
}

watch(
  () => props.eventRevision,
  async () => {
    await refreshUnreadCount()
    if (isOpen.value) await loadNotifications()
  },
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
  void refreshUnreadCount()
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <div ref="menu" class="notification-menu">
    <button
      class="icon-button notification-button"
      :class="{ 'notification-button--open': isOpen }"
      type="button"
      aria-label="Notifications"
      aria-controls="notification-popover"
      :aria-expanded="isOpen"
      @click="toggleMenu"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
      <span
        v-if="unreadCount > 0"
        class="notification-count"
        :aria-label="`${unreadCount} unread notifications`"
      >
        {{ badgeText }}
      </span>
    </button>

    <section
      v-if="isOpen"
      id="notification-popover"
      class="notification-popover"
      aria-label="Notifications"
    >
      <header class="notification-popover__header">
        <div class="notification-heading">
          <h2>Notifications</h2>
          <span class="notification-new-count">{{ unreadCount }} new</span>
        </div>
        <button
          class="mark-all-button"
          type="button"
          :disabled="!finalEventId || isMarkingAll || notifications.length === 0"
          @click="markAllAsRead"
        >
          {{ isMarkingAll ? 'Marking…' : 'Mark all as read' }}
        </button>
      </header>

      <p v-if="errorMessage" class="notification-error" role="alert">{{ errorMessage }}</p>
      <div v-if="isLoading" class="notification-state">Loading notifications…</div>
      <div v-else-if="notifications.length === 0" class="notification-state">
        {{ errorMessage ? 'Notifications could not be loaded.' : 'You’re all caught up.' }}
      </div>
      <div v-else class="notification-list">
        <article
          v-for="notification in notifications"
          :key="notification.id"
          class="notification-item"
          :class="[
            `notification-item--${eventTone(notification.type)}`,
            { 'notification-item--expanded': expandedId === notification.id },
          ]"
        >
          <button
            class="notification-summary"
            type="button"
            :aria-expanded="expandedId === notification.id"
            @click="toggleNotification(notification)"
          >
            <span class="notification-icon" aria-hidden="true">
              <svg v-if="notification.type === 'ALARM_RAISED'" viewBox="0 0 24 24">
                <path
                  d="M12 8v4m0 4h.01M20.2 18H3.8a1 1 0 0 1-.87-1.5l8.2-14a1 1 0 0 1 1.74 0l8.2 14a1 1 0 0 1-.87 1.5Z"
                />
              </svg>
              <svg v-else-if="notification.type === 'DEVICE_OFFLINE'" viewBox="0 0 24 24">
                <path
                  d="M2 8.8a15 15 0 0 1 17.4-2.1M5.2 12a10 10 0 0 1 8.7-2.1M8.6 15.4a5 5 0 0 1 4.2-.8M12 19h.01M3 3l18 18"
                />
              </svg>
              <svg v-else-if="notification.type === 'DEVICE_ONLINE'" viewBox="0 0 24 24">
                <path
                  d="M2 8.8a15 15 0 0 1 20 0M5.2 12a10 10 0 0 1 13.6 0M8.6 15.4a5 5 0 0 1 6.8 0M12 19h.01"
                />
              </svg>
              <svg v-else-if="notification.type === 'RULE_TRIGGERED'" viewBox="0 0 24 24">
                <path d="M13.2 2.8 4.8 13h6l-.8 8.2 9.2-11h-6.4l.4-7.4Z" />
              </svg>
              <svg v-else viewBox="0 0 24 24">
                <circle cx="9" cy="8" r="3.2" />
                <path
                  d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8"
                />
              </svg>
            </span>
            <span class="notification-copy">
              <span class="notification-type">{{ eventLabel(notification.type) }}</span>
              <span class="notification-message">{{ notification.message }}</span>
            </span>
            <span class="notification-time">{{ timestampLabel(notification.timestamp) }}</span>
            <span
              v-if="!notification.isRead"
              class="notification-unread-dot"
              aria-label="Unread"
            ></span>
          </button>
          <div v-if="expandedId === notification.id" class="notification-detail">
            <p v-for="line in detailLines(notification.detail)" :key="line">{{ line }}</p>
            <p
              v-if="detailLines(notification.detail).length === 0"
              class="notification-detail__empty"
            >
              No additional details.
            </p>
          </div>
        </article>
      </div>

      <footer class="notification-popover__footer">
        <button type="button" @click="isOpen = false">
          View full event logs <span aria-hidden="true">→</span>
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.notification-menu {
  position: relative;
}
.notification-button {
  color: #4f46c7;
}
.notification-button--open,
.notification-button:hover {
  background: #f0effb;
}
.notification-count {
  position: absolute;
  top: 0;
  right: -1px;
  display: grid;
  min-width: 20px;
  height: 18px;
  place-items: center;
  padding: 0 4px;
  border: 2px solid #fff;
  border-radius: 10px;
  background: #4f46c7;
  color: #fff;
  font-size: 9px;
  font-weight: 700;
}
.notification-popover {
  position: absolute;
  top: calc(100% + 13px);
  right: 0;
  z-index: 8;
  width: min(360px, calc(100vw - 32px));
  overflow: hidden;
  border: 1px solid #dde0e7;
  border-radius: 14px;
  background: #fff;
  box-shadow:
    0 8px 32px rgb(23 29 48 / 12%),
    0 2px 6px rgb(23 29 48 / 5%);
  color: #202233;
}
.notification-popover__header {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 19px;
  border-bottom: 1px solid #edeef3;
}
.notification-heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}
.notification-heading h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}
.notification-new-count {
  padding: 4px 8px;
  border-radius: 12px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.mark-all-button {
  padding: 5px 0 5px 5px;
  border: 0;
  background: transparent;
  color: #4f46c7;
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
}
.mark-all-button:hover:not(:disabled) {
  color: #342ca7;
  text-decoration: underline;
}
.mark-all-button:disabled {
  color: #a7a9b5;
  cursor: default;
}
.notification-list {
  max-height: min(400px, calc(100vh - 190px));
  overflow-y: auto;
}
.notification-item {
  border-bottom: 1px solid #edeef3;
  background: #fafaff;
}
.notification-summary {
  display: flex;
  width: 100%;
  min-height: 64px;
  align-items: center;
  gap: 12px;
  padding: 10px 19px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.notification-summary:hover {
  background: #f5f5fc;
}
.notification-icon {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  place-items: center;
  border-radius: 10px;
  background: #f0effb;
  color: #4f46c7;
}
.notification-icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.notification-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}
.notification-type {
  overflow: hidden;
  color: #4f46c7;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.2;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}
.notification-message {
  overflow: hidden;
  color: #202233;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
}
.notification-time {
  align-self: flex-start;
  flex: 0 0 auto;
  margin-top: 3px;
  color: #a7adba;
  font-size: 10px;
  white-space: nowrap;
}
.notification-unread-dot {
  width: 8px;
  height: 8px;
  flex: 0 0 8px;
  align-self: flex-end;
  margin-bottom: 5px;
  border-radius: 50%;
  background: #4f46c7;
}
.notification-item--alarm .notification-icon {
  background: #fff0f0;
  color: #e53935;
}
.notification-item--alarm .notification-type {
  color: #e53935;
}
.notification-item--alarm.notification-item--expanded,
.notification-item--alarm .notification-detail {
  background: #fff4f4;
}
.notification-item--offline .notification-icon {
  background: #fff8ec;
  color: #f59e0b;
}
.notification-item--offline .notification-type {
  color: #f59e0b;
}
.notification-item--offline.notification-item--expanded,
.notification-item--offline .notification-detail {
  background: #fffaf1;
}
.notification-item--online .notification-icon {
  background: #e8def8;
  color: #34c759;
}
.notification-item--online .notification-type {
  color: #20b94a;
}
.notification-item--online.notification-item--expanded,
.notification-item--online .notification-detail {
  background: #f4fbf5;
}
.notification-item--rule .notification-item--expanded,
.notification-item--rule .notification-detail {
  background: #f5f3ff;
}
.notification-item--user .notification-item--expanded,
.notification-item--user .notification-detail {
  background: #f5f6fa;
}
.notification-detail {
  display: grid;
  gap: 6px;
  padding: 10px 20px 14px 67px;
  color: #727787;
  font-size: 11px;
  line-height: 1.5;
}
.notification-detail p {
  margin: 0;
  overflow-wrap: anywhere;
}
.notification-detail__empty {
  font-style: italic;
}
.notification-state {
  display: grid;
  min-height: 112px;
  place-items: center;
  padding: 20px;
  color: #858a99;
  font-size: 12px;
  text-align: center;
}
.notification-error {
  margin: 0;
  padding: 9px 18px;
  border-bottom: 1px solid #ffd2cf;
  background: #fff4f3;
  color: #b42318;
  font-size: 11px;
}
.notification-popover__footer {
  display: grid;
  min-height: 43px;
  place-items: center;
  background: #f7f8ff;
}
.notification-popover__footer button {
  padding: 8px 12px;
  border: 0;
  background: transparent;
  color: #4f46c7;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}
.notification-popover__footer button:hover {
  color: #342ca7;
}
@media (max-width: 560px) {
  .notification-popover {
    position: fixed;
    top: 80px;
    right: 12px;
    width: min(360px, calc(100vw - 24px));
  }
}
</style>
