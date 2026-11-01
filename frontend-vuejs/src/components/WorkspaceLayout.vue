<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiRequest, unwrapData } from '@/services/api'
import { postAuth } from '@/services/auth'

type Profile = { name?: string; email?: string }

const route = useRoute()
const router = useRouter()
const profile = ref<Profile | null>(null)
const isLoggingOut = ref(false)
const profileError = ref('')
const profileMenu = ref<HTMLElement | null>(null)
const isProfileMenuOpen = ref(false)
const pageTitle = computed(() => String(route.meta.title || 'Dashboard'))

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

  const accessToken = sessionStorage.getItem('tnexus_access_token')
  if (!accessToken) {
    await router.replace({ name: 'login' })
    return
  }
  try {
    profile.value = unwrapData(await apiRequest<Profile>('/users/me'))
  } catch (error) {
    profileError.value = error instanceof Error ? error.message : 'Unable to load your profile.'
    if ('status' in (error as object) && (error as { status?: number }).status === 401) {
      sessionStorage.removeItem('tnexus_access_token')
      sessionStorage.removeItem('tnexus_refresh_token')
      await router.replace({ name: 'login' })
    }
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})

async function logout(): Promise<void> {
  const accessToken = sessionStorage.getItem('tnexus_access_token') || ''
  isProfileMenuOpen.value = false
  isLoggingOut.value = true
  try {
    if (accessToken) await postAuth('/auth/logout', { accessToken })
  } catch {
    // Credentials must be cleared even when the API is unavailable.
  } finally {
    sessionStorage.removeItem('tnexus_access_token')
    sessionStorage.removeItem('tnexus_refresh_token')
    await router.replace({ name: 'login' })
    isLoggingOut.value = false
  }
}
</script>

<template>
  <div class="workspace">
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
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
          </svg>
          <span>Dashboard</span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'devices' }"
          to="/devices"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="7" width="17" height="12.5" rx="2" />
            <path
              d="M8 7V5.8a1.8 1.8 0 0 1 1.8-1.8h4.4A1.8 1.8 0 0 1 16 5.8V7M8 12h.01M12 12h.01M16 12h.01"
            />
          </svg>
          <span>Devices</span>
          <span v-if="route.name === 'devices'" class="nav-indicator" aria-hidden="true"></span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'rules' }"
          to="/rules"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5h12M8 12h12M8 19h12M3.5 5h.01M3.5 12h.01M3.5 19h.01" />
          </svg>
          <span>Rules</span>
        </RouterLink>
        <RouterLink
          class="nav-link"
          :class="{ 'nav-link--active': route.name === 'users' }"
          to="/users"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8" />
          </svg>
          <span>Users</span>
        </RouterLink>
      </nav>
    </aside>

    <section
      class="workspace-main"
      :class="{ 'workspace-main--dashboard': route.name === 'dashboard' }"
    >
      <header class="workspace-header">
        <h1 class="page-title">{{ pageTitle }}</h1>
        <div class="header-actions">
          <button class="icon-button notification-button" type="button" aria-label="Notifications">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            <span class="notification-count" aria-label="99 notifications">99</span>
          </button>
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
              <div class="dropdown-account">
                <strong>{{ profile?.name || 'TNexus user' }}</strong
                ><span>{{ profile?.email || '—' }}</span>
              </div>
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
  display: grid;
  gap: 5px;
  padding: 5px 5px 12px;
  border-bottom: 1px solid #eff0f4;
  font-size: 12px;
}
.dropdown-account span {
  color: #858a99;
  font-size: 11px;
}
.profile-dropdown button {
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
.profile-dropdown button:hover {
  background: #ffe9e7;
}
.profile-dropdown button:disabled {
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
    width: 72px;
    align-items: center;
    padding-right: 10px;
    padding-left: 10px;
  }
  .workspace-brand {
    padding: 0;
  }
  .workspace-brand > span:last-child,
  .nav-link span:not(.nav-indicator) {
    display: none;
  }
  .sidebar-nav {
    width: 100%;
    margin-top: 42px;
  }
  .nav-link {
    justify-content: center;
    padding: 0;
  }
  .nav-link svg {
    width: 20px;
    height: 20px;
  }
  .nav-indicator {
    position: absolute;
    right: 8px;
  }
  .workspace-main {
    margin-left: 72px;
  }
  .workspace-header {
    height: 72px;
    padding-right: 18px;
    padding-left: 20px;
  }
  .header-actions {
    gap: 10px;
  }
  .workspace-content {
    padding: 26px 18px;
  }
}
@media (max-width: 440px) {
  .workspace-footer span:last-child {
    display: none;
  }
  .workspace-header {
    padding-right: 14px;
    padding-left: 14px;
  }
}
</style>
