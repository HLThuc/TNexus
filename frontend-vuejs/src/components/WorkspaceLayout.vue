<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import NotificationBell from '@/components/NotificationBell.vue'
import { webSocketContextKey } from '@/composables/useWebSocket'
import { clearAuthTokens, getAccessToken, postAuth } from '@/services/auth'
import { getCurrentUser } from '@/services/users'

type Profile = { name?: string; email?: string }

const route = useRoute()
const router = useRouter()
const profile = ref<Profile | null>(null)
const isLoggingOut = ref(false)
const profileError = ref('')
const profileMenu = ref<HTMLElement | null>(null)
const isProfileMenuOpen = ref(false)
const pageTitle = computed(() => String(route.meta.title || 'Dashboard'))
const websocket = inject(webSocketContextKey)
if (!websocket) throw new Error('Workspace WebSocket context is unavailable.')
const notificationEventRevision = ref(0)
const realtimeEventNotice = ref('')
let realtimeNoticeTimeout: number | undefined
const unsubscribeNotificationEvents = websocket.subscribeEvents((event) => {
  notificationEventRevision.value += 1
  const data = event.data && typeof event.data === 'object' ? event.data : null
  const eventMessage =
    (typeof event.message === 'string' && event.message) ||
    (data && 'message' in data && typeof data.message === 'string' ? data.message : '')
  if (!eventMessage) return
  realtimeEventNotice.value = eventMessage
  window.clearTimeout(realtimeNoticeTimeout)
  realtimeNoticeTimeout = window.setTimeout(() => (realtimeEventNotice.value = ''), 4000)
})

function handleDocumentPointerDown(event: PointerEvent): void {
  if (event.target instanceof Node && !profileMenu.value?.contains(event.target)) {
    isProfileMenuOpen.value = false
  }
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') isProfileMenuOpen.value = false
}

onMounted(async () => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)

  const accessToken = getAccessToken()
  if (!accessToken) {
    await router.replace({ name: 'login' })
    return
  }
  try {
    profile.value = await getCurrentUser()
  } catch (error) {
    profileError.value = error instanceof Error ? error.message : 'Unable to load your profile.'
    if ('status' in (error as object) && (error as { status?: number }).status === 401) {
      clearAuthTokens()
      await router.replace({ name: 'login' })
    }
  }
})

onBeforeUnmount(() => {
  unsubscribeNotificationEvents()
  window.clearTimeout(realtimeNoticeTimeout)
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})

async function logout(): Promise<void> {
  const accessToken = getAccessToken() || ''
  isProfileMenuOpen.value = false
  isLoggingOut.value = true
  try {
    if (accessToken) await postAuth('/auth/logout', { accessToken })
  } catch {
    // Credentials must be cleared even when the API is unavailable.
  } finally {
    clearAuthTokens()
    await router.replace({ name: 'login' })
    isLoggingOut.value = false
  }
}

function navigateToSettings(): void {
  isProfileMenuOpen.value = false
  void router.push({ name: 'settings' })
}
</script>

<template>
  <div class="workspace">
    <Transition name="realtime-toast">
      <div v-if="realtimeEventNotice" class="realtime-event-toast" role="status" aria-live="polite">
        <span class="realtime-event-toast__indicator" aria-hidden="true"></span>
        <span>{{ realtimeEventNotice }}</span>
      </div>
    </Transition>
    <aside class="sidebar">
      <RouterLink class="workspace-brand" to="/dashboard" aria-label="TNexus dashboard">
        <span class="brand-symbol">T</span>
        <span>Nexus</span>
      </RouterLink>

      <nav class="sidebar-nav" aria-label="Main navigation">
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'dashboard' }"
          to="/dashboard"
          aria-label="Dashboard"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="3.5" width="6" height="7" rx="1.2" />
            <rect x="13" y="3.5" width="7.5" height="4" rx="1.2" />
            <rect x="13" y="10.5" width="7.5" height="10" rx="1.2" />
            <rect x="3.5" y="13.5" width="6" height="7" rx="1.2" />
          </svg>
          <span>Dashboard</span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'devices' }"
          to="/devices"
          aria-label="Devices"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              transform="translate(-32 -182)"
              d="M37.8396 195.75H37.8327M40.6178 195.75H40.6109M44.0837 190.75V193.25M44.0837 193.25H36.4436C35.6764 193.25 35.0544 193.81 35.0544 194.5V197C35.0544 197.691 35.6764 198.251 36.4436 198.251H47.5564C48.3236 198.251 48.9456 197.691 48.9456 197V194.5C48.9456 193.81 48.3236 193.25 47.5564 193.25H44.0837ZM46.0563 188.982C45.7983 188.749 45.4919 188.565 45.1546 188.439C44.8174 188.313 44.4558 188.248 44.0907 188.248C43.7256 188.248 43.3641 188.313 43.0268 188.439C42.6896 188.565 42.3832 188.749 42.1251 188.982M48.0149 187.213C46.973 186.276 45.5602 185.75 44.0872 185.75C42.6142 185.75 41.2014 186.276 40.1595 187.213"
            />
          </svg>
          <span>Devices</span>
          <span v-if="route.name === 'devices'" class="nav-indicator" aria-hidden="true"></span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'rules' }"
          to="/rules"
          aria-label="Rules"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              transform="translate(-32 -238)"
              d="M37.8333 247.167V250.5C37.8333 250.942 38.0089 251.366 38.3215 251.679C38.634 251.991 39.058 252.167 39.5 252.167H42.8333M37.8333 247.167H39.5C40.4205 247.167 41.1667 246.42 41.1667 245.5V242.167C41.1667 241.246 40.4205 240.5 39.5 240.5H36.1667C35.2462 240.5 34.5 241.246 34.5 242.167V245.5C34.5 246.42 35.2462 247.167 36.1667 247.167H37.8333ZM42.8333 252.167V253.833C42.8333 254.754 43.5795 255.5 44.5 255.5H47.8333C48.7538 255.5 49.5 254.754 49.5 253.833V250.5C49.5 249.58 48.7538 248.833 47.8333 248.833H44.5C43.5795 248.833 42.8333 249.58 42.8333 250.5V252.167Z"
            />
          </svg>
          <span>Rules</span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'users' }"
          to="/users"
          aria-label="Users"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8" />
          </svg>
          <span>Users</span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'mqtt-lab' }"
          to="/mqtt-lab"
          aria-label="MQTT Lab"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 8.5a10 10 0 0 1 14 0M8 11.5a5.8 5.8 0 0 1 8 0M10.8 14.4a1.8 1.8 0 0 1 2.4 0M12 18h.01" />
          </svg>
          <span>MQTT Lab</span>
          <span v-if="route.name === 'mqtt-lab'" class="nav-indicator" aria-hidden="true"></span>
        </RouterLink>
      </nav>
      <div class="sidebar-settings-wrap">
        <RouterLink
          class="nav-link sidebar-settings"
          :class="{ 'nav-link--active': route.name === 'settings' }"
          to="/settings"
          aria-label="Settings"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <g clip-path="url(#clip0_222_2397)">
              <path
                d="M7.5 10C7.5 11.3798 8.62021 12.5 10 12.5C11.3798 12.5 12.5 11.3798 12.5 10C12.5 8.62021 11.3798 7.5 10 7.5C8.62021 7.5 7.5 8.62021 7.5 10V10"
                stroke-width="1.66667"
                stroke="currentColor"
              />
              <path
                d="M16.1666 12.5C15.9396 13.0143 16.0485 13.6149 16.4416 14.0167L16.4916 14.0667C16.8045 14.3793 16.9804 14.8035 16.9804 15.2458C16.9804 15.6882 16.8045 16.1124 16.4916 16.425C16.179 16.738 15.7548 16.9138 15.3124 16.9138C14.8701 16.9138 14.4459 16.738 14.1333 16.425L14.0833 16.375C13.6814 15.982 13.0808 15.8731 12.5666 16.1C12.0629 16.3159 11.7354 16.8103 11.7333 17.3583V17.5C11.7333 18.4205 10.9871 19.1667 10.0666 19.1667C9.14611 19.1667 8.39992 18.4205 8.39992 17.5V17.425C8.38672 16.8606 8.02981 16.3616 7.49992 16.1667C6.98568 15.9397 6.38507 16.0486 5.98325 16.4417L5.93325 16.4917C5.62064 16.8046 5.19643 16.9805 4.75409 16.9805C4.31174 16.9805 3.88753 16.8046 3.57492 16.4917C3.26196 16.1791 3.08611 15.7549 3.08611 15.3125C3.08611 14.8702 3.26196 14.446 3.57492 14.1333L3.62492 14.0833C4.01797 13.6815 4.12687 13.0809 3.89992 12.5667C3.68403 12.063 3.18962 11.7355 2.64159 11.7333H2.49992C1.57944 11.7333 0.833252 10.9872 0.833252 10.0667C0.833252 9.1462 1.57944 8.40001 2.49992 8.40001H2.57492C3.13936 8.38681 3.63836 8.0299 3.83325 7.50001C4.06021 6.98577 3.95131 6.38517 3.55825 5.98334L3.50825 5.93334C3.19529 5.62073 3.01944 5.19653 3.01944 4.75418C3.01944 4.31183 3.19529 3.88762 3.50825 3.57501C3.82087 3.26205 4.24507 3.0862 4.68742 3.0862C5.12977 3.0862 5.55397 3.26205 5.86659 3.57501L5.91658 3.62501C6.31841 4.01806 6.91901 4.12697 7.43325 3.90001H7.49992C8.00364 3.68412 8.33107 3.18971 8.33325 2.64168V2.50001C8.33325 1.57954 9.07944 0.833344 9.99992 0.833344C10.9204 0.833344 11.6666 1.57954 11.6666 2.50001V2.57501C11.6688 3.12305 11.9962 3.61745 12.4999 3.83334C13.0142 4.0603 13.6148 3.9514 14.0166 3.55834L14.0666 3.50834C14.3792 3.19538 14.8034 3.01953 15.2458 3.01953C15.6881 3.01953 16.1123 3.19538 16.4249 3.50834C16.7379 3.82096 16.9137 4.24516 16.9137 4.68751C16.9137 5.12986 16.7379 5.55406 16.4249 5.86668L16.3749 5.91668C15.9819 6.3185 15.873 6.9191 16.0999 7.43334V7.50001C16.3158 8.00374 16.8102 8.33116 17.3583 8.33334H17.4999C18.4204 8.33334 19.1666 9.07953 19.1666 10C19.1666 10.9205 18.4204 11.6667 17.4999 11.6667H17.4249C16.8769 11.6689 16.3825 11.9963 16.1666 12.5V12.5"
                stroke-width="1.66667"
                stroke="currentColor"
              />
            </g>
            <defs>
              <clipPath id="clip0_222_2397">
                <rect width="20" height="20" fill="white" />
              </clipPath>
            </defs>
          </svg>
          <span>Settings</span>
        </RouterLink>
      </div>
    </aside>

    <section
      class="workspace-main"
      :class="{ 'workspace-main--dashboard': route.name === 'dashboard' }"
    >
      <header class="workspace-header">
        <RouterLink class="workspace-mobile-brand" to="/dashboard" aria-label="TNexus dashboard">
          <span class="brand-symbol">T</span>
          <span>Nexus</span>
        </RouterLink>
        <div class="workspace-header-title">
          <slot name="header-title">
            <h1 class="page-title">{{ pageTitle }}</h1>
          </slot>
        </div>
        <div class="header-actions">
          <NotificationBell :event-revision="notificationEventRevision" />
          <div ref="profileMenu" class="profile-menu">
            <button
              class="profile-trigger"
              :class="{ 'profile-trigger--open': isProfileMenuOpen }"
              type="button"
              aria-controls="profile-dropdown"
              :aria-expanded="isProfileMenuOpen"
              :aria-label="isProfileMenuOpen ? 'Close user menu' : 'Open user menu'"
              @click="isProfileMenuOpen = !isProfileMenuOpen"
            >
              <span class="profile-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
                </svg>
              </span>
              <svg class="chevron" viewBox="0 0 20 20" aria-hidden="true">
                <path d="m6.5 12 3.5-3.5 3.5 3.5" />
              </svg>
            </button>
            <div v-if="isProfileMenuOpen" id="profile-dropdown" class="profile-dropdown">
              <button class="dropdown-account" type="button" @click="navigateToSettings">
                <strong>{{ profile?.name || 'TNexus user' }}</strong
                ><span>{{ profile?.email || '—' }}</span>
              </button>
              <p v-if="profileError" class="profile-error">{{ profileError }}</p>
              <button type="button" :disabled="isLoggingOut" @click="logout">
                {{ isLoggingOut ? 'Logging out…' : 'Logout' }}
              </button>
            </div>
          </div>
        </div>
      </header>
      <main class="workspace-content"><slot /></main>
      <footer v-if="route.name !== 'dashboard'" class="workspace-footer">
        <span>© 2026 TNexus</span><span>IoT operations, made clear.</span>
      </footer>
    </section>
  </div>
</template>

<style>
:root {
  font-family:
    'DM Sans',
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
  color: #202233;
  background: #f7f8fc;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}

body {
  min-width: 320px;
  min-height: 100vh;
  margin: 0;
}
button,
input,
select {
  font: inherit;
}
button:focus-visible,
a:focus-visible,
summary:focus-visible,
input:focus-visible,
select:focus-visible {
  outline: 3px solid rgb(79 70 199 / 24%);
  outline-offset: 3px;
}
a {
  color: inherit;
  text-decoration: none;
}
.workspace {
  display: flex;
  min-height: 100vh;
  background: #f7f8fc;
}
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 3;
  display: flex;
  width: 240px;
  flex-direction: column;
  padding: 26px 16px 18px;
  border-right: 1px solid #e8e9ef;
  background: #f7f8ff;
}
.workspace-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 8px;
  color: #202233;
  font-size: 23px;
  font-weight: 500;
  letter-spacing: -0.5px;
}
.sidebar-nav {
  margin-top: 50px;
}
.brand-symbol {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: #4f46c7;
  color: #fff;
  font-size: 22px;
}
.sidebar-nav {
  display: grid;
  gap: 8px;
}
.sidebar-settings-wrap {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid #e1e4ee;
}
.sidebar-settings {
  color: #625cf2;
}
.nav-link {
  position: relative;
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 13px;
  padding: 0 16px;
  border-radius: 8px;
  color: #6d7281;
  background: #fff;
  font-size: 14px;
  font-weight: 500;
  transition:
    background 0.15s,
    color 0.15s;
}
.nav-link:hover {
  background: #f7f6fc;
  color: #4f46c7;
}
.nav-link--active {
  background: #f0effb;
  color: #4f46c7;
  font-weight: 600;
}
.nav-link svg,
.icon-button svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.nav-indicator {
  width: 5px;
  height: 5px;
  margin-left: auto;
  border-radius: 50%;
  background: #4f46c7;
}
.workspace-main {
  display: flex;
  min-width: 0;
  min-height: 100vh;
  flex: 1;
  flex-direction: column;
  margin-left: 240px;
}
.workspace-header {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  height: 88px;
  align-items: center;
  justify-content: space-between;
  padding: 0 32px;
  border-bottom: 1px solid #e9eaf0;
  background: rgb(255 255 255 / 96%);
}
.workspace-mobile-brand {
  display: none;
}
.workspace-header-title {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  align-items: center;
}
.realtime-event-toast {
  position: fixed;
  z-index: 20;
  top: 104px;
  right: 28px;
  display: flex;
  max-width: min(420px, calc(100vw - 32px));
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border: 1px solid #e7e8f1;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(31 35 61 / 14%);
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.realtime-event-toast__indicator {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #4f46c7;
}
.realtime-toast-enter-active,
.realtime-toast-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.realtime-toast-enter-from,
.realtime-toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
.page-title {
  margin: 0;
  color: #202233;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.35px;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 20px;
}
.icon-button {
  position: relative;
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.icon-button:hover {
  background: #f6f5fb;
  color: #4f46c7;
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
.profile-menu {
  position: relative;
}
.profile-trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background 0.15s;
}
.profile-trigger:hover,
.profile-trigger--open {
  background: #f0effb;
}
.profile-trigger:focus-visible {
  outline: 3px solid rgb(79 70 199 / 24%);
  outline-offset: 3px;
}
.profile-avatar {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 50%;
  background: #fff;
  color: #4f46c7;
}
.profile-avatar svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.chevron {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #777d91;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transform: rotate(180deg);
  transition: transform 0.15s ease;
}
.profile-trigger--open .chevron {
  transform: rotate(0);
}
.profile-dropdown {
  position: absolute;
  top: calc(100% + 15px);
  right: 0;
  z-index: 5;
  width: 264px;
  padding: 12px 8px;
  border: 1px solid #e9eaf0;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 14px 32px rgb(22 28 45 / 12%);
}
.dropdown-account {
  width: 100%;
  display: grid;
  gap: 5px;
  padding: 8px 7px 13px;
  border: 0;
  border-bottom: 1px solid #eff0f4;
  background: #fff;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 12px;
}
.dropdown-account:hover strong {
  color: #4f46c7;
}
.dropdown-account:focus-visible {
  outline: 2px solid rgb(79 70 199 / 35%);
  outline-offset: -2px;
  border-radius: 6px;
}
.dropdown-account span {
  color: #858a99;
  font-size: 11px;
}
.profile-dropdown button:not(.dropdown-account) {
  width: 100%;
  margin-top: 9px;
  padding: 9px;
  border: 0;
  border-radius: 7px;
  background: #fff4f3;
  color: #b42318;
  text-align: left;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}
.profile-dropdown button:not(.dropdown-account):hover {
  background: #ffe9e7;
}
.profile-dropdown button:not(.dropdown-account):disabled {
  opacity: 0.6;
  cursor: wait;
}
.profile-error {
  margin: 9px 5px;
  color: #b42318;
  font-size: 11px;
}
.workspace-content {
  width: 100%;
  max-width: 1520px;
  flex: 1;
  margin: 0 auto;
  padding: 38px clamp(24px, 3.2vw, 48px) 34px;
}
.workspace-main--dashboard {
  background: #fff;
}
.workspace-main--dashboard .workspace-content {
  max-width: none;
  padding: 0;
}
.workspace-footer {
  display: flex;
  justify-content: space-between;
  padding: 15px clamp(24px, 3.2vw, 48px);
  border-top: 1px solid #ececf2;
  color: #a0a3ae;
  font-size: 10px;
}
@media (max-width: 760px) {
  .sidebar {
    position: fixed;
    inset: auto 0 0;
    z-index: 10;
    width: auto;
    height: calc(57px + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
    flex-direction: row;
    align-items: center;
    padding: 6px 12px calc(6px + env(safe-area-inset-bottom, 0px));
    border: 0;
    border-top: 1px solid rgb(226 232 240 / 90%);
    background: rgb(255 255 255 / 95%);
    backdrop-filter: blur(12px);
  }
  .sidebar > .workspace-brand {
    display: none;
  }
  .sidebar-nav {
    display: grid;
    width: auto;
    min-width: 0;
    flex: 4 1 0;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    align-items: center;
    margin: 0;
    gap: 0;
  }
  .sidebar-settings-wrap {
    display: flex;
    min-width: 0;
    flex: 1 1 0;
    justify-content: center;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .nav-link {
    display: grid;
    width: 44px;
    min-height: 44px;
    place-items: center;
    justify-self: center;
    padding: 0;
    border-radius: 12px;
    background: transparent;
    color: #727787;
  }
  .nav-link--active {
    background: #eef2ff;
    color: #4f46c7;
  }
  .nav-link span:not(.nav-indicator) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    clip-path: inset(50%);
  }
  .nav-link svg {
    width: 22px;
    height: 22px;
  }
  .nav-indicator {
    display: none;
  }
  .workspace-main {
    min-height: 100vh;
    margin-left: 0;
  }
  .workspace-header {
    display: grid;
    height: auto;
    min-height: 110px;
    grid-template-areas:
      'brand actions'
      'title title';
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: 36px 35px;
    align-content: center;
    gap: 12px 8px;
    padding: 12px 16px;
  }
  .workspace-mobile-brand {
    display: inline-flex;
    min-width: 0;
    grid-area: brand;
    align-items: center;
    gap: 7px;
    color: #171b2b;
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.35px;
  }
  .workspace-mobile-brand .brand-symbol {
    width: 36px;
    height: 36px;
    flex: 0 0 auto;
    font-size: 22px;
  }
  .workspace-header-title {
    width: 100%;
    grid-area: title;
  }
  .workspace-header-title > * {
    min-width: 0;
  }
  .header-actions {
    grid-area: actions;
    justify-self: end;
  }
  .header-actions {
    gap: 10px;
  }
  .workspace-content {
    padding: 26px 18px calc(83px + env(safe-area-inset-bottom, 0px));
  }
  .workspace-main--dashboard .workspace-content {
    padding-bottom: calc(57px + env(safe-area-inset-bottom, 0px));
  }
}
@media (max-width: 440px) {
  .workspace-footer span:last-child {
    display: none;
  }
  .workspace-header {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
