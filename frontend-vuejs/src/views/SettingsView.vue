<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import { AuthenticatedApiError } from '@/services/api'
import { changeCurrentUserPassword, getCurrentUser, renameUser } from '@/services/users'
import type { UserProfile } from '@/types/user'

type SettingsTab = 'profile' | 'security'

const activeTab = ref<SettingsTab>('profile')
const profile = ref<UserProfile | null>(null)
const isLoadingProfile = ref(true)
const profileError = ref('')
const isEditingName = ref(false)
const editedName = ref('')
const isSavingName = ref(false)
const nameError = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const confirmNewPassword = ref('')
const currentPasswordError = ref('')
const newPasswordError = ref('')
const passwordError = ref('')
const isSavingPassword = ref(false)
const toastMessage = ref('')
const toastKind = ref<'success' | 'error'>('success')
let toastTimer: ReturnType<typeof setTimeout> | undefined

const avatarInitial = computed(() =>
  (profile.value?.name || profile.value?.email || 'U').charAt(0).toUpperCase(),
)

function formatEnum(value?: string): string {
  if (!value) return '—'
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function formatJoinedDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function showToast(message: string, kind: 'success' | 'error' = 'success'): void {
  toastMessage.value = message
  toastKind.value = kind
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastMessage.value = ''), 3600)
}

async function loadProfile(): Promise<void> {
  isLoadingProfile.value = true
  profileError.value = ''
  try {
    profile.value = await getCurrentUser()
    if (!profile.value) profileError.value = 'Your profile could not be found.'
  } catch (error) {
    profileError.value = error instanceof Error ? error.message : 'Unable to load your profile.'
  } finally {
    isLoadingProfile.value = false
  }
}

function startRename(): void {
  if (!profile.value) return
  editedName.value = profile.value.name || ''
  nameError.value = ''
  isEditingName.value = true
}

async function saveName(): Promise<void> {
  const user = profile.value
  const name = editedName.value.trim()
  if (!user) return
  if (!name) {
    nameError.value = 'Name cannot be empty.'
    return
  }

  isSavingName.value = true
  nameError.value = ''
  try {
    const updatedUser = await renameUser(user.id, name)
    profile.value = { ...user, ...updatedUser, name }
    isEditingName.value = false
    showToast('Name updated successfully.')
  } catch (error) {
    nameError.value = error instanceof Error ? error.message : 'Unable to update your name.'
  } finally {
    isSavingName.value = false
  }
}

function getPasswordErrorStatus(error: unknown): 'current' | 'new' | 'general' {
  if (!(error instanceof AuthenticatedApiError) || error.status !== 403) return 'general'
  const message = error.message.toLowerCase()
  if (message.includes('old') || message.includes('current')) return 'current'
  if (message.includes('same') || message.includes('differ') || message.includes('new password')) {
    return 'new'
  }
  return 'general'
}

async function submitPasswordChange(): Promise<void> {
  currentPasswordError.value = ''
  newPasswordError.value = ''
  passwordError.value = ''

  if (!currentPassword.value) {
    currentPasswordError.value = 'Enter your current password.'
    return
  }
  if (newPassword.value.length < 8 || newPassword.value.length > 64) {
    newPasswordError.value = 'Password must be between 8 and 64 characters.'
    return
  }
  if (newPassword.value !== confirmNewPassword.value) {
    newPasswordError.value = 'New passwords do not match.'
    return
  }

  isSavingPassword.value = true
  try {
    await changeCurrentUserPassword(currentPassword.value, newPassword.value)
    currentPassword.value = ''
    newPassword.value = ''
    confirmNewPassword.value = ''
    showToast('Password updated successfully.')
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to update your password.'
    const errorField = getPasswordErrorStatus(error)
    if (errorField === 'current') currentPasswordError.value = message
    else if (errorField === 'new') newPasswordError.value = message
    else passwordError.value = message
  } finally {
    isSavingPassword.value = false
  }
}

onMounted(() => {
  void loadProfile()
})

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <WorkspaceLayout>
    <section class="settings-page" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Settings</h2>

      <div class="settings-layout">
        <nav class="settings-tabs" aria-label="Settings sections">
          <button
            type="button"
            :class="{ 'settings-tab--active': activeTab === 'profile' }"
            :aria-current="activeTab === 'profile' ? 'page' : undefined"
            @click="activeTab = 'profile'"
          >
            Profile
          </button>
          <button
            type="button"
            :class="{ 'settings-tab--active': activeTab === 'security' }"
            :aria-current="activeTab === 'security' ? 'page' : undefined"
            @click="activeTab = 'security'"
          >
            Security
          </button>
        </nav>

        <div class="settings-content" :aria-busy="isLoadingProfile && activeTab === 'profile'">
          <p v-if="activeTab === 'profile' && profileError" class="settings-error" role="alert">
            {{ profileError }} <button type="button" @click="loadProfile">Try again</button>
          </p>
          <div v-if="isLoadingProfile && activeTab === 'profile'" class="settings-loading">
            <span class="settings-spinner" aria-hidden="true"></span>Loading your profile…
          </div>

          <template v-else-if="activeTab === 'profile' && profile">
            <section class="settings-card identity-card" aria-label="Profile information">
              <div class="profile-initial" aria-hidden="true">{{ avatarInitial }}</div>
              <form v-if="isEditingName" class="rename-form" @submit.prevent="saveName">
                <label class="sr-only" for="settings-name">Full name</label>
                <input id="settings-name" v-model="editedName" maxlength="120" autofocus />
                <button class="small-primary-button" type="submit" :disabled="isSavingName">
                  {{ isSavingName ? 'Saving…' : 'Save' }}
                </button>
                <button
                  class="text-button"
                  type="button"
                  :disabled="isSavingName"
                  @click="isEditingName = false"
                >
                  Cancel
                </button>
                <p v-if="nameError" class="field-error" role="alert">{{ nameError }}</p>
              </form>
              <div v-else class="profile-name-row">
                <h3>{{ profile.name || 'Unnamed user' }}</h3>
                <button
                  class="edit-name-button"
                  type="button"
                  aria-label="Edit full name"
                  @click="startRename"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="m11.5 4.5 4 4M3.5 16.5l3.8-.8L16 7a2.1 2.1 0 0 0-3-3l-8.7 8.7z" />
                  </svg>
                </button>
              </div>
              <p class="profile-email">{{ profile.email || '—' }}</p>
              <div class="profile-badges">
                <span
                  v-if="profile.role"
                  class="settings-role-badge"
                  :class="`role--${profile.role.toLowerCase().replaceAll('_', '-')}`"
                >
                  {{ formatEnum(profile.role) }}
                </span>
                <span
                  v-if="profile.status"
                  class="settings-status-badge"
                  :class="`status--${profile.status.toLowerCase().replaceAll('_', '-')}`"
                >
                  <i aria-hidden="true"></i>{{ formatEnum(profile.status) }}
                </span>
              </div>
            </section>

            <section class="settings-card account-card" aria-labelledby="account-details-heading">
              <h3 id="account-details-heading">Account Details</h3>
              <dl class="account-details">
                <div>
                  <dt>User ID</dt>
                  <dd>{{ profile.id || '—' }}</dd>
                </div>
                <div>
                  <dt>Parent ID</dt>
                  <dd>{{ profile.parentId || '—' }}</dd>
                </div>
                <div>
                  <dt>Joined Date</dt>
                  <dd>{{ formatJoinedDate(profile.createdAt) }}</dd>
                </div>
              </dl>
            </section>
          </template>

          <section
            v-else-if="activeTab === 'security'"
            class="settings-card security-card"
            aria-labelledby="change-password-heading"
          >
            <h3 id="change-password-heading">Change Password</h3>
            <p class="security-description">
              Ensure your account is using a secure password to stay protected.
            </p>
            <form class="password-form" @submit.prevent="submitPasswordChange">
              <label class="settings-field">
                <span>Current Password</span>
                <input
                  v-model="currentPassword"
                  type="password"
                  autocomplete="current-password"
                  placeholder="Enter your current password"
                  required
                />
                <small v-if="currentPasswordError" class="field-error" role="alert">{{
                  currentPasswordError
                }}</small>
              </label>
              <label class="settings-field">
                <span>New Password</span>
                <input
                  v-model="newPassword"
                  type="password"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="64"
                  placeholder="Enter your new password"
                  required
                />
                <small v-if="newPasswordError" class="field-error" role="alert">{{
                  newPasswordError
                }}</small>
                <small v-else class="field-hint">Must be between 8 and 64 characters.</small>
              </label>
              <label class="settings-field">
                <span>Confirm New Password</span>
                <input
                  v-model="confirmNewPassword"
                  type="password"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="64"
                  placeholder="Re-enter your new password"
                  required
                />
              </label>
              <p v-if="passwordError" class="field-error" role="alert">{{ passwordError }}</p>
              <button class="save-password-button" type="submit" :disabled="isSavingPassword">
                {{ isSavingPassword ? 'Saving…' : 'Save changes' }}
              </button>
            </form>
          </section>
        </div>
      </div>

      <Transition name="settings-toast">
        <div
          v-if="toastMessage"
          class="settings-toast"
          :class="`toast--${toastKind}`"
          role="status"
        >
          <span aria-hidden="true">{{ toastKind === 'success' ? '✓' : '!' }}</span>
          {{ toastMessage }}
          <button type="button" aria-label="Dismiss message" @click="toastMessage = ''">×</button>
        </div>
      </Transition>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.settings-page {
  min-height: calc(100vh - 190px);
}
.settings-page > h2 {
  margin: 0 0 24px;
  color: #20283d;
  font-size: 20px;
  font-weight: 700;
}
.settings-layout {
  display: grid;
  grid-template-columns: 190px minmax(0, 660px);
  align-items: start;
  gap: 20px;
}
.settings-tabs {
  display: grid;
  gap: 4px;
  padding-top: 52px;
}
.settings-tabs button {
  min-height: 41px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #60708f;
  text-align: left;
  font-size: 13px;
  cursor: pointer;
}
.settings-tabs button:hover,
.settings-tabs .settings-tab--active {
  background: #edf0ff;
  color: #5958f2;
}
.settings-tabs .settings-tab--active {
  font-weight: 600;
}
.settings-content {
  display: grid;
  gap: 24px;
  min-width: 0;
}
.settings-card {
  border: 1px solid #dfe4f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(18 34 66 / 3%);
}
.identity-card {
  display: flex;
  min-height: 278px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 28px;
}
.profile-initial {
  display: grid;
  width: 84px;
  height: 84px;
  place-items: center;
  border: 3px solid #e0e6ff;
  border-radius: 50%;
  background: #f0f2ff;
  color: #635bfa;
  font-size: 32px;
  font-weight: 600;
}
.profile-name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  margin-top: 18px;
}
.profile-name-row h3,
.security-card > h3 {
  margin: 0;
  color: #182238;
  font-size: 20px;
  font-weight: 700;
}
.edit-name-button {
  position: absolute;
  right: -35px;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #768199;
  cursor: pointer;
  margin-left: 0;
}
.edit-name-button:hover {
  background: #f1f2ff;
  color: #5958f2;
}
.edit-name-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.profile-email {
  margin: 8px 0 0;
  color: #697996;
  font-size: 14px;
}
.profile-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 18px;
}
.settings-role-badge,
.settings-status-badge {
  display: inline-flex;
  min-height: 28px;
  align-items: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 18px;
  font-size: 11px;
  font-weight: 500;
}
.role--super-admin {
  border-color: #ffdddd;
  background: #fff4f4;
  color: #e23e43;
}
.role--admin {
  border-color: #ffe6b5;
  background: #fff9ec;
  color: #a76b00;
}
.role--user {
  border-color: #d7f3e2;
  background: #f0fbf4;
  color: #21864b;
}
.settings-status-badge {
  border-color: #d6f5e1;
  background: #f0fbf4;
  color: #158344;
}
.settings-status-badge i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #18a957;
}
.settings-status-badge.status--inactive,
.settings-status-badge.status--force-change,
.settings-status-badge.status--suspended {
  border-color: #ffe6b5;
  background: #fff9ec;
  color: #a76b00;
}
.settings-status-badge.status--inactive i,
.settings-status-badge.status--force-change i,
.settings-status-badge.status--suspended i {
  background: #e9a323;
}
.account-card {
  padding: 24px;
}
.account-card > h3 {
  margin: 0;
  padding-bottom: 15px;
  border-bottom: 1px solid #e5e9f1;
  color: #20283d;
  font-size: 14px;
  font-weight: 600;
}
.account-details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px 18px;
  margin: 20px 0 0;
}
.account-details div {
  display: grid;
  gap: 7px;
}
.account-details dt {
  color: #667795;
  font-size: 12px;
}
.account-details dd {
  margin: 0;
  color: #20283d;
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.security-card {
  padding: 32px;
}
.security-card > h3 {
  font-size: 18px;
}
.security-description {
  margin: 8px 0 24px;
  color: #697996;
  font-size: 13px;
  line-height: 1.5;
}
.password-form {
  display: grid;
  gap: 19px;
}
.settings-field {
  display: grid;
  gap: 8px;
  color: #20283d;
  font-size: 12px;
  font-weight: 600;
}
.settings-field input,
.rename-form input {
  width: 100%;
  min-width: 0;
  height: 43px;
  box-sizing: border-box;
  padding: 0 13px;
  border: 1px solid #dce2ed;
  border-radius: 8px;
  outline: none;
  background: #fff;
  color: #20283d;
  font-size: 13px;
  font-weight: 400;
}
.settings-field input::placeholder {
  color: #9aa2b2;
}
.settings-field input:focus,
.rename-form input:focus {
  border-color: #7772f5;
  box-shadow: 0 0 0 3px rgb(98 92 242 / 12%);
}
.field-hint {
  color: #697996;
  font-size: 11px;
  font-weight: 400;
}
.field-error,
.settings-error {
  color: #c0393e;
  font-size: 12px;
  font-weight: 400;
}
.save-password-button,
.small-primary-button {
  width: fit-content;
  min-height: 41px;
  padding: 0 18px;
  border: 0;
  border-radius: 8px;
  background: #625cf2;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.save-password-button:hover:not(:disabled),
.small-primary-button:hover:not(:disabled) {
  background: #514bdc;
}
.save-password-button:disabled,
.small-primary-button:disabled {
  cursor: wait;
  opacity: 0.65;
}
.rename-form {
  display: flex;
  width: min(100%, 410px);
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 15px;
}
.rename-form input {
  flex: 1 1 100%;
  text-align: center;
  font-size: 17px;
  font-weight: 600;
}
.rename-form .field-error {
  flex-basis: 100%;
  margin: 0;
}
.text-button {
  min-height: 38px;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: #697996;
  cursor: pointer;
  font-size: 12px;
}
.settings-loading {
  display: flex;
  min-height: 220px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #697996;
  font-size: 13px;
}
.settings-spinner {
  width: 17px;
  height: 17px;
  border: 2px solid #e2e4fa;
  border-top-color: #625cf2;
  border-radius: 50%;
  animation: settings-spin 0.7s linear infinite;
}
@keyframes settings-spin {
  to {
    transform: rotate(360deg);
  }
}
.settings-error {
  margin: 0;
}
.settings-error button {
  border: 0;
  background: none;
  color: #514bdc;
  cursor: pointer;
  text-decoration: underline;
}
.settings-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 30;
  display: flex;
  max-width: min(420px, calc(100vw - 32px));
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid #d9e8dd;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 12px 35px rgb(26 39 61 / 14%);
  color: #226b3d;
  font-size: 13px;
}
.settings-toast.toast--error {
  border-color: #f1d3d3;
  color: #b42318;
}
.settings-toast > span {
  display: grid;
  width: 22px;
  height: 22px;
  flex: 0 0 22px;
  place-items: center;
  border-radius: 50%;
  background: #eaf8ef;
  font-weight: 700;
}
.settings-toast.toast--error > span {
  background: #fff0ef;
}
.settings-toast button {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: #81899a;
  font-size: 18px;
  cursor: pointer;
}
.settings-toast-enter-active,
.settings-toast-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.settings-toast-enter-from,
.settings-toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
@media (max-width: 920px) {
  .settings-layout {
    grid-template-columns: 155px minmax(0, 1fr);
    gap: 14px;
  }
}
@media (max-width: 620px) {
  .settings-layout {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .settings-tabs {
    grid-template-columns: 1fr 1fr;
    padding-top: 0;
  }
  .settings-tabs button {
    text-align: center;
  }
  .identity-card {
    min-height: 250px;
  }
  .security-card,
  .account-card {
    padding: 22px 18px;
  }
  .account-details {
    gap: 20px 12px;
  }
}
</style>
