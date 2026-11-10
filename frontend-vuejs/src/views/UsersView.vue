<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import BaseModal from '@/components/base/BaseModal.vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import {
  createUser as createUserRequest,
  deleteUser as deleteUserRequest,
  getUserById,
  getUserPasswordUrl,
  getUsersPage,
  renameUser as renameUserRequest,
} from '@/services/users'
import type { UserListPagination, UserProfile, UserRole } from '@/types/user'

const PAGE_SIZE = 10
const users = ref<UserProfile[]>([])
const search = ref('')
const roleFilter = ref('ALL')
const page = ref(1)
const pagination = ref<UserListPagination>({
  page: 1,
  limit: PAGE_SIZE,
  totalPage: 1,
  totalItem: 0,
  canNext: false,
  canPrev: false,
})
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref('')
const toastMessage = ref('')
const toastKind = ref<'success' | 'error'>('success')
const isCreateOpen = ref(false)
const createEmail = ref('')
const createName = ref('')
const createPassword = ref('')
const createRole = ref<UserRole>('USER')
const createError = ref('')
const selectedUser = ref<UserProfile | null>(null)
const isLoadingDetail = ref(false)
const isRenameOpen = ref(false)
const renameValue = ref('')
const renameError = ref('')
const isPasswordUrlOpen = ref(false)
const passwordUrl = ref('')
const passwordUrlError = ref('')
const isLoadingPasswordUrl = ref(false)
const isDeleteOpen = ref(false)
const isDeleting = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
let requestId = 0

const totalPages = computed(() => Math.max(1, pagination.value.totalPage || 1))
const pageNumbers = computed(() => {
  const start = Math.max(1, Math.min(page.value - 1, totalPages.value - 2))
  return Array.from({ length: Math.min(totalPages.value, 3) }, (_, index) => start + index)
})
const rangeStart = computed(() =>
  pagination.value.totalItem ? (page.value - 1) * PAGE_SIZE + 1 : 0,
)
const rangeEnd = computed(() => Math.min(page.value * PAGE_SIZE, pagination.value.totalItem))

async function loadUsers(): Promise<void> {
  const currentRequest = ++requestId
  isLoading.value = true
  errorMessage.value = ''
  try {
    const result = await getUsersPage(page.value, PAGE_SIZE, search.value, roleFilter.value)
    if (currentRequest !== requestId) return
    users.value = result.users
    pagination.value = result.pagination
  } catch (error) {
    if (currentRequest !== requestId) return
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load users.'
    users.value = []
  } finally {
    if (currentRequest === requestId) isLoading.value = false
  }
}

function handleSearch(): void {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void loadUsers()
  }, 300)
}

function handleRoleChange(): void {
  page.value = 1
  void loadUsers()
}

function goToPage(nextPage: number): void {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return
  page.value = nextPage
  void loadUsers()
}

function showToast(message: string, kind: 'success' | 'error' = 'success'): void {
  toastMessage.value = message
  toastKind.value = kind
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastMessage.value = ''), 3600)
}

function formatEnum(value?: string): string {
  if (!value) return '—'
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function roleClass(role?: string): string {
  if (role === 'SUPER_ADMIN') return 'role--super-admin'
  if (role === 'ADMIN') return 'role--admin'
  return 'role--user'
}

function statusClass(status?: string): string {
  return `status--${(status || 'unknown').toLowerCase().replaceAll('_', '-')}`
}

function formatDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function openCreate(): void {
  createEmail.value = ''
  createName.value = ''
  createPassword.value = ''
  createRole.value = 'USER'
  createError.value = ''
  isCreateOpen.value = true
}

function closeCreate(): void {
  if (!isSaving.value) isCreateOpen.value = false
}

async function submitCreate(): Promise<void> {
  const email = createEmail.value.trim()
  const name = createName.value.trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    createError.value = 'Enter a valid email address.'
    return
  }
  if (!name) {
    createError.value = 'Enter the user’s full name.'
    return
  }
  if (createPassword.value.length < 8 || createPassword.value.length > 64) {
    createError.value = 'Password must be between 8 and 64 characters.'
    return
  }

  isSaving.value = true
  createError.value = ''
  try {
    await createUserRequest({
      email,
      name,
      password: createPassword.value,
      role: createRole.value,
    })
    isCreateOpen.value = false
    showToast('User created successfully.')
    page.value = 1
    await loadUsers()
  } catch (error) {
    createError.value = error instanceof Error ? error.message : 'Unable to create this user.'
  } finally {
    isSaving.value = false
  }
}

async function openDetails(user: UserProfile): Promise<void> {
  selectedUser.value = user
  isLoadingDetail.value = true
  try {
    selectedUser.value = await getUserById(user.id)
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Unable to load user details.', 'error')
  } finally {
    isLoadingDetail.value = false
  }
}

function closeDetails(): void {
  if (isRenameOpen.value || isPasswordUrlOpen.value || isDeleteOpen.value) return
  selectedUser.value = null
}

function startRename(): void {
  if (!selectedUser.value) return
  renameValue.value = selectedUser.value.name || ''
  renameError.value = ''
  isRenameOpen.value = true
}

async function saveRename(): Promise<void> {
  const user = selectedUser.value
  const name = renameValue.value.trim()
  if (!user) return
  if (!name) {
    renameError.value = 'Name cannot be empty.'
    return
  }
  isSaving.value = true
  renameError.value = ''
  try {
    const updatedUser = await renameUserRequest(user.id, name)
    selectedUser.value = { ...user, ...updatedUser, name }
    users.value = users.value.map((item) => (item.id === user.id ? { ...item, name } : item))
    isRenameOpen.value = false
    showToast('User name updated.')
  } catch (error) {
    renameError.value = error instanceof Error ? error.message : 'Unable to rename this user.'
  } finally {
    isSaving.value = false
  }
}

async function openPasswordUrl(): Promise<void> {
  if (!selectedUser.value) return
  isPasswordUrlOpen.value = true
  isLoadingPasswordUrl.value = true
  passwordUrl.value = ''
  passwordUrlError.value = ''
  try {
    passwordUrl.value = await getUserPasswordUrl(selectedUser.value.id)
    if (!passwordUrl.value) passwordUrlError.value = 'The server did not return a reset URL.'
  } catch (error) {
    passwordUrlError.value =
      error instanceof Error ? error.message : 'Unable to generate a reset URL.'
  } finally {
    isLoadingPasswordUrl.value = false
  }
}

async function copyPasswordUrl(): Promise<void> {
  try {
    await navigator.clipboard.writeText(passwordUrl.value)
    showToast('Reset link copied to clipboard.')
  } catch {
    passwordUrlError.value = 'Could not copy the link. Select and copy it manually.'
  }
}

async function confirmDelete(): Promise<void> {
  const user = selectedUser.value
  if (!user) return
  isDeleting.value = true
  try {
    await deleteUserRequest(user.id)
    isDeleteOpen.value = false
    selectedUser.value = null
    showToast('User deleted successfully.')
    const lastPage = Math.max(1, Math.ceil((pagination.value.totalItem - 1) / PAGE_SIZE))
    if (page.value > lastPage) page.value = lastPage
    await loadUsers()
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Unable to delete this user.', 'error')
  } finally {
    isDeleting.value = false
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (isCreateOpen.value) closeCreate()
  else if (isRenameOpen.value) isRenameOpen.value = false
  else if (isPasswordUrlOpen.value) isPasswordUrlOpen.value = false
  else if (isDeleteOpen.value) isDeleteOpen.value = false
  else selectedUser.value = null
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  void loadUsers()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleKeydown)
  if (searchTimer) clearTimeout(searchTimer)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <WorkspaceLayout>
    <section class="users-page" aria-labelledby="users-heading">
      <div class="users-heading">
        <div>
          <h2 id="users-heading">User Management</h2>
          <p>Manage user roles, permissions, and account statuses.</p>
        </div>
        <button class="primary-button create-user-button" type="button" @click="openCreate">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
          Create User
        </button>
      </div>

      <div class="users-toolbar">
        <label class="users-search">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.8" cy="8.8" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            v-model="search"
            type="search"
            placeholder="Search by email or name..."
            aria-label="Search by email or name"
            @input="handleSearch"
          />
        </label>
        <label class="role-filter">
          <span class="sr-only">Filter by role</span>
          <select v-model="roleFilter" @change="handleRoleChange">
            <option value="ALL">All Roles</option>
            <option value="SUPER_ADMIN">Super Admin</option>
            <option value="ADMIN">Admin</option>
            <option value="USER">User</option>
          </select>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg>
        </label>
        <button
          class="refresh-button"
          type="button"
          aria-label="Refresh users"
          :disabled="isLoading"
          @click="loadUsers"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M16.5 8A6.7 6.7 0 0 0 4.7 5.5L3.5 7M3.5 4v3h3M3.5 12a6.7 6.7 0 0 0 11.8 2.5l1.2-1.5m0 3v-3h-3"
            />
          </svg>
        </button>
      </div>

      <section class="users-table-card" aria-label="Users list" :aria-busy="isLoading">
        <p v-if="errorMessage" class="users-error" role="alert">
          {{ errorMessage }} <button type="button" @click="loadUsers">Try again</button>
        </p>
        <div class="users-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(user, index) in users"
                :key="user.id"
                class="user-row"
                tabindex="0"
                @click="openDetails(user)"
                @keydown.enter="openDetails(user)"
                @keydown.space.prevent="openDetails(user)"
              >
                <td>
                  <span class="user-email">
                    <span
                      class="user-avatar"
                      :class="`avatar-tone-${index % 4}`"
                      aria-hidden="true"
                    >
                      {{ (user.name || user.email || 'U').slice(0, 1).toUpperCase() }}
                    </span>
                    {{ user.email || '—' }}
                  </span>
                </td>
                <td>{{ user.name || '—' }}</td>
                <td>
                  <span class="role-badge" :class="roleClass(user.role)">{{
                    formatEnum(user.role)
                  }}</span>
                </td>
                <td>
                  <span class="status-badge" :class="statusClass(user.status)"
                    ><i aria-hidden="true"></i>{{ formatEnum(user.status) }}</span
                  >
                </td>
              </tr>
              <tr v-if="isLoading && users.length === 0">
                <td colspan="4">
                  <div class="table-message"><span class="spinner"></span>Loading users…</div>
                </td>
              </tr>
              <tr v-else-if="!isLoading && users.length === 0 && !errorMessage">
                <td colspan="4">
                  <div class="empty-state">
                    <span class="empty-icon" aria-hidden="true">
                      <svg viewBox="0 0 32 32">
                        <circle cx="12" cy="10" r="4" />
                        <path
                          d="M4 26v-2a8 8 0 0 1 16 0v2M23 11a4 4 0 0 1 0 8M25 22a6 6 0 0 1 3 5"
                        />
                      </svg>
                    </span>
                    <strong>{{
                      search || roleFilter !== 'ALL' ? 'No matching users' : 'No users yet'
                    }}</strong>
                    <p>
                      {{
                        search || roleFilter !== 'ALL'
                          ? 'Try adjusting your search or role filter.'
                          : 'Create a user to start managing your team.'
                      }}
                    </p>
                    <button
                      v-if="!search && roleFilter === 'ALL'"
                      class="primary-button"
                      type="button"
                      @click="openCreate"
                    >
                      Create User
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <footer class="users-pagination">
        <p>
          Showing <strong>{{ rangeStart }}–{{ rangeEnd }}</strong> of
          <strong>{{ pagination.totalItem }}</strong> users
        </p>
        <nav class="pagination-controls" aria-label="Users pages">
          <button type="button" :disabled="page <= 1 || isLoading" @click="goToPage(page - 1)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 4.5-5.5 5.5 5.5 5.5" /></svg
            >Previous
          </button>
          <button
            v-for="number in pageNumbers"
            :key="number"
            type="button"
            class="page-number"
            :class="{ 'is-current': number === page }"
            :aria-current="number === page ? 'page' : undefined"
            :aria-label="`Page ${number}`"
            :disabled="isLoading"
            @click="goToPage(number)"
          >
            {{ number }}
          </button>
          <button
            type="button"
            :disabled="page >= totalPages || isLoading"
            @click="goToPage(page + 1)"
          >
            Next<svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
            </svg>
          </button>
        </nav>
      </footer>
    </section>

    <Transition name="toast">
      <div v-if="toastMessage" class="users-toast" :class="`toast--${toastKind}`" role="status">
        <span class="toast-icon" aria-hidden="true">{{ toastKind === 'success' ? '✓' : '!' }}</span>
        {{ toastMessage }}
        <button type="button" aria-label="Dismiss message" @click="toastMessage = ''">×</button>
      </div>
    </Transition>

    <Transition name="drawer">
      <div v-if="selectedUser" class="drawer-backdrop" @click.self="closeDetails">
        <aside class="user-drawer" role="dialog" aria-modal="true" aria-label="User details">
          <header class="drawer-header">
            <span class="drawer-avatar" aria-hidden="true">{{
              (selectedUser.name || selectedUser.email || 'U').slice(0, 1).toUpperCase()
            }}</span>
            <div class="drawer-identity">
              <strong>{{ selectedUser.email || 'User details' }}</strong>
              <span
                ><svg viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="8" cy="5" r="2.4" />
                  <path d="M3.5 13a4.5 4.5 0 0 1 9 0" />
                </svg>
                ID: {{ selectedUser.id }}</span
              >
            </div>
            <button
              class="icon-button drawer-close"
              type="button"
              aria-label="Close user details"
              @click="selectedUser = null"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
            </button>
          </header>
          <div class="drawer-content">
            <p v-if="isLoadingDetail" class="detail-loading">
              <span class="spinner"></span>Loading user details…
            </p>
            <section class="detail-card" aria-labelledby="basic-info-heading">
              <h3 id="basic-info-heading">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M5 2.5h7l4 4v11H5zM12 2.5v4h4M8 10h5M8 13h5" /></svg
                >Basic Information
              </h3>
              <dl>
                <div>
                  <dt>Full Name</dt>
                  <dd>{{ selectedUser.name || '—' }}</dd>
                </div>
                <div>
                  <dt>Role</dt>
                  <dd>
                    <span class="role-badge" :class="roleClass(selectedUser.role)">{{
                      formatEnum(selectedUser.role)
                    }}</span>
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span class="status-badge" :class="statusClass(selectedUser.status)"
                      ><i aria-hidden="true"></i>{{ formatEnum(selectedUser.status) }}</span
                    >
                  </dd>
                </div>
              </dl>
            </section>
            <section class="detail-card" aria-labelledby="system-details-heading">
              <h3 id="system-details-heading">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <rect x="3" y="3" width="14" height="14" rx="1" />
                  <path d="M3 7h14M7 7v10" /></svg
                >System Details
              </h3>
              <dl>
                <div>
                  <dt>Parent ID</dt>
                  <dd>{{ selectedUser.parentId || '—' }}</dd>
                </div>
                <div>
                  <dt>Created At</dt>
                  <dd>{{ formatDate(selectedUser.createdAt) }}</dd>
                </div>
              </dl>
            </section>
          </div>
          <footer class="drawer-actions">
            <div class="drawer-action-row">
              <button type="button" class="secondary-button" @click="startRename">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M11.5 4.5 15 8M3.5 16.5l3.8-.8L16 7a2.1 2.1 0 0 0-3-3l-8.7 8.7zM11 16.5h5.5"
                  /></svg
                >Rename
              </button>
              <button type="button" class="secondary-button" @click="openPasswordUrl">
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <rect x="4" y="8.5" width="12" height="9" rx="1.5" />
                  <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5" /></svg
                >Reset Password
              </button>
            </div>
            <button type="button" class="delete-user-button" @click="isDeleteOpen = true">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4.5 6h11M8 6V3.5h4V6m2.5 0-.7 10.5H6.2L5.5 6M8.5 9v4.5m3-4.5v4.5" /></svg
              >Delete User
            </button>
          </footer>
        </aside>
      </div>
    </Transition>

    <BaseModal
      v-if="isCreateOpen"
      title="Create new user"
      labelled-by="create-user-title"
      panel-class="users-modal"
      @close="closeCreate"
    >
      <form class="modal-form" @submit.prevent="submitCreate">
        <header class="modal-heading">
          <div>
            <h2 id="create-user-title">Create New User</h2>
            <p>Add a new user to your system and assign a role.</p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Close dialog"
            :disabled="isSaving"
            @click="closeCreate"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <div class="modal-fields">
          <label class="form-field"
            ><span>Email Address <b>*</b></span
            ><input
              v-model="createEmail"
              type="email"
              autocomplete="email"
              placeholder="user@example.com"
              required
          /></label>
          <label class="form-field"
            ><span>Full Name <b>*</b></span
            ><input
              v-model="createName"
              type="text"
              autocomplete="name"
              placeholder="e.g. John Doe"
              maxlength="120"
              required
          /></label>
          <label class="form-field"
            ><span>Password <b>*</b></span
            ><input
              v-model="createPassword"
              type="password"
              autocomplete="new-password"
              placeholder="At least 8 characters"
              minlength="8"
              maxlength="64"
              required
            /><small>Must be between 8 and 64 characters.</small></label
          >
          <label class="form-field"
            ><span>Role <b>*</b></span
            ><span class="form-select-wrap"
              ><select v-model="createRole">
                <option value="USER">User</option>
                <option value="ADMIN">Admin</option></select
              ><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg></span
          ></label>
          <p v-if="createError" class="form-error" role="alert">{{ createError }}</p>
        </div>
        <footer class="modal-footer">
          <button class="secondary-button" type="button" :disabled="isSaving" @click="closeCreate">
            Cancel</button
          ><button class="primary-button" type="submit" :disabled="isSaving">
            {{ isSaving ? 'Creating…' : 'Create User' }}
          </button>
        </footer>
      </form>
    </BaseModal>

    <BaseModal
      v-if="isRenameOpen"
      title="Rename user"
      labelled-by="rename-user-title"
      panel-class="small-users-modal"
      @close="isRenameOpen = false"
    >
      <form class="modal-form" @submit.prevent="saveRename">
        <header class="modal-heading">
          <div>
            <h2 id="rename-user-title">Rename User</h2>
            <p>Update the name associated with this account.</p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Close dialog"
            @click="isRenameOpen = false"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <div class="modal-fields">
          <label class="form-field"
            ><span>Full Name <b>*</b></span
            ><input v-model="renameValue" type="text" maxlength="120" autofocus required
          /></label>
          <p v-if="renameError" class="form-error" role="alert">{{ renameError }}</p>
        </div>
        <footer class="modal-footer">
          <button
            class="secondary-button"
            type="button"
            :disabled="isSaving"
            @click="isRenameOpen = false"
          >
            Cancel</button
          ><button class="primary-button" type="submit" :disabled="isSaving">
            {{ isSaving ? 'Saving…' : 'Save Changes' }}
          </button>
        </footer>
      </form>
    </BaseModal>

    <BaseModal
      v-if="isPasswordUrlOpen"
      title="Reset password link"
      labelled-by="password-url-title"
      panel-class="small-users-modal"
      @close="isPasswordUrlOpen = false"
    >
      <div class="modal-form">
        <header class="modal-heading">
          <div>
            <h2 id="password-url-title">Reset Password</h2>
            <p>Generate a secure link for {{ selectedUser?.name || 'this user' }}.</p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Close dialog"
            @click="isPasswordUrlOpen = false"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <div class="modal-fields">
          <p class="reset-warning">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 2.5 18 17H2zM10 7v4m0 2.5v.1" /></svg
            >This link expires in 15 minutes. Send it to the user via a secure channel.
          </p>
          <p v-if="isLoadingPasswordUrl" class="table-message">
            <span class="spinner"></span>Generating reset link…
          </p>
          <div v-else-if="passwordUrl" class="copy-url-row">
            <input :value="passwordUrl" readonly aria-label="Password reset URL" /><button
              class="secondary-button"
              type="button"
              @click="copyPasswordUrl"
            >
              Copy
            </button>
          </div>
          <p v-if="passwordUrlError" class="form-error" role="alert">{{ passwordUrlError }}</p>
        </div>
        <footer class="modal-footer">
          <button class="secondary-button" type="button" @click="isPasswordUrlOpen = false">
            Close
          </button>
        </footer>
      </div>
    </BaseModal>

    <BaseModal
      v-if="isDeleteOpen"
      title="Delete user"
      labelled-by="delete-user-title"
      panel-class="small-users-modal"
      @close="isDeleting ? undefined : (isDeleteOpen = false)"
    >
      <div class="modal-form">
        <header class="modal-heading">
          <div>
            <h2 id="delete-user-title">Delete User?</h2>
            <p>This action cannot be undone.</p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Close dialog"
            :disabled="isDeleting"
            @click="isDeleteOpen = false"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <div class="modal-fields">
          <p class="delete-warning">
            You are about to permanently delete
            <strong>{{ selectedUser?.name || selectedUser?.email }}</strong> and their account
            access.
          </p>
        </div>
        <footer class="modal-footer">
          <button
            class="secondary-button"
            type="button"
            :disabled="isDeleting"
            @click="isDeleteOpen = false"
          >
            Cancel</button
          ><button
            class="danger-button"
            type="button"
            :disabled="isDeleting"
            @click="confirmDelete"
          >
            {{ isDeleting ? 'Deleting…' : 'Delete User' }}
          </button>
        </footer>
      </div>
    </BaseModal>
  </WorkspaceLayout>
</template>

<style>
.users-page {
  display: flex;
  min-height: calc(100vh - 150px);
  flex-direction: column;
}
.users-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin: 0 0 26px;
}
.users-heading h2 {
  margin: 0;
  color: #202233;
  font-size: 25px;
  font-weight: 700;
  letter-spacing: -0.75px;
}
.users-heading p {
  margin: 5px 0 0;
  color: #778198;
  font-size: 12px;
}
.primary-button,
.secondary-button,
.danger-button,
.delete-user-button,
.refresh-button,
.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  transition:
    background 150ms ease,
    border-color 150ms ease,
    transform 150ms ease;
}
.primary-button {
  min-height: 40px;
  padding: 0 16px;
  background: #625cf2;
  color: white;
}
.primary-button:hover:not(:disabled) {
  background: #514bdc;
}
.primary-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
}
.create-user-button {
  margin-top: 2px;
}
.users-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 69px;
  margin: 0 0 8px;
  padding: 15px 16px;
  border: 1px solid #dfe3ed;
  border-radius: 12px;
  background: #fff;
}
.users-search {
  display: flex;
  width: min(400px, 100%);
  height: 37px;
  align-items: center;
  gap: 9px;
  padding: 0 11px;
  border: 1px solid #dfe4ed;
  border-radius: 8px;
  background: #fff;
}
.users-search svg {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: #8e98aa;
  stroke-width: 1.5;
  stroke-linecap: round;
}
.users-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font-size: 13px;
}
.users-search input::placeholder {
  color: #7e8490;
}
.role-filter {
  position: relative;
  display: block;
  width: 148px;
  height: 37px;
}
.role-filter select,
.form-select-wrap select {
  width: 100%;
  height: 100%;
  appearance: none;
  padding: 0 34px 0 13px;
  border: 1px solid #dfe4ed;
  border-radius: 8px;
  background: #fff;
  color: #25283a;
  font-size: 13px;
  cursor: pointer;
}
.role-filter > svg,
.form-select-wrap > svg {
  position: absolute;
  top: 50%;
  right: 11px;
  width: 15px;
  height: 15px;
  transform: translateY(-50%);
  fill: none;
  stroke: #71809a;
  stroke-width: 1.6;
  pointer-events: none;
}
.refresh-button {
  width: 36px;
  height: 36px;
  margin-left: auto;
  border-color: #e2e6ef;
  background: white;
  color: #727d92;
}
.refresh-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.refresh-button:hover:not(:disabled) {
  background: #f7f7ff;
  color: #514bdc;
}
.users-table-card {
  overflow: hidden;
  border: 1px solid #d9deea;
  border-radius: 9px;
  background: white;
}
.users-table-scroll {
  width: 100%;
  overflow-x: auto;
}
.users-table-card table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.users-table-card thead {
  background: #f7f8fd;
}
.users-table-card th {
  height: 47px;
  padding: 0 22px;
  color: #68728a;
  font-size: 11px;
  font-weight: 500;
}
.users-table-card th:first-child {
  width: 42%;
}
.users-table-card th:nth-child(2) {
  width: 25%;
}
.users-table-card th:nth-child(3) {
  width: 18%;
}
.users-table-card th:last-child {
  width: 15%;
}
.users-table-card td {
  height: 72px;
  padding: 0 22px;
  border-top: 1px solid #e8ebf2;
  color: #25283a;
  font-size: 13px;
}
.user-row {
  cursor: pointer;
  transition: background 140ms ease;
}
.user-row:hover,
.user-row:focus-visible {
  background: #fafaff;
}
.user-email {
  display: inline-flex;
  align-items: center;
  gap: 11px;
}
.user-avatar {
  display: grid;
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  place-items: center;
  border-radius: 50%;
  background: #eeefff;
  color: #625cf2;
  font-size: 12px;
  font-weight: 700;
}
.avatar-tone-1 {
  background: #e9f4ff;
  color: #3a78bd;
}
.avatar-tone-2 {
  background: #fff3e7;
  color: #bb762d;
}
.avatar-tone-3 {
  background: #f3eafd;
  color: #8b5db3;
}
.role-badge {
  display: inline-flex;
  min-height: 22px;
  align-items: center;
  padding: 0 9px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
}
.role--super-admin {
  background: #fff1f1;
  color: #e34848;
}
.role--admin {
  background: #fff8e6;
  color: #bd7800;
}
.role--user {
  background: #ecfbf2;
  color: #2e9b5b;
}
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  color: #313749;
  font-size: 12px;
}
.status-badge i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #99a1b1;
}
.status--active {
  color: #278b51;
}
.status--active i {
  background: #36ba6c;
}
.status--inactive,
.status--force-change {
  color: #9a6b0b;
}
.status--inactive i,
.status--force-change i {
  background: #edae36;
}
.status--suspended {
  color: #cf4a4a;
}
.status--suspended i {
  background: #e76363;
}
.table-message {
  display: flex;
  min-height: 94px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #788297;
  font-size: 13px;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid #e3e5f4;
  border-top-color: #625cf2;
  border-radius: 50%;
  animation: spin 750ms linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.empty-state {
  display: flex;
  min-height: 265px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #24283a;
  text-align: center;
}
.empty-icon {
  display: grid;
  width: 50px;
  height: 50px;
  place-items: center;
  margin-bottom: 12px;
  border-radius: 15px;
  background: #f1f0ff;
}
.empty-icon svg {
  width: 28px;
  height: 28px;
  fill: none;
  stroke: #625cf2;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.empty-state strong {
  font-size: 14px;
}
.empty-state p {
  margin: 6px 0 14px;
  color: #8790a3;
  font-size: 12px;
}
.empty-state .primary-button {
  min-height: 34px;
}
.users-error {
  margin: 0;
  padding: 12px 16px;
  border-bottom: 1px solid #f4d0d0;
  background: #fff6f6;
  color: #b43e3e;
  font-size: 13px;
}
.users-error button {
  margin-left: 8px;
  border: 0;
  background: transparent;
  color: #514bdc;
  cursor: pointer;
  font-weight: 600;
}
.users-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: auto;
  padding: 18px 0 0;
}
.users-pagination p {
  margin: 0;
  color: #7c8496;
  font-size: 12px;
}
.users-pagination strong {
  color: #596174;
  font-weight: 500;
}
.pagination-controls {
  display: flex;
  align-items: center;
  gap: 7px;
}
.pagination-controls button {
  display: inline-flex;
  min-width: 39px;
  height: 36px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid #e4e7ef;
  border-radius: 8px;
  background: #fff;
  color: #626c81;
  cursor: pointer;
  font-size: 12px;
}
.pagination-controls button:hover:not(:disabled) {
  border-color: #c9c7ff;
  color: #514bdc;
}
.pagination-controls button:disabled {
  color: #adb4c1;
  cursor: not-allowed;
}
.pagination-controls svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.pagination-controls .page-number {
  min-width: 36px;
  padding: 0;
}
.pagination-controls .page-number.is-current {
  border-color: #f0efff;
  background: #f0efff;
  color: #514bdc;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  clip-path: inset(50%);
}

/* User details drawer */
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 15;
  display: flex;
  justify-content: flex-end;
  background: rgb(26 33 49 / 38%);
}
.user-drawer {
  display: flex;
  width: min(432px, 100%);
  height: 100%;
  flex-direction: column;
  background: #fff;
  box-shadow: -14px 0 40px rgb(22 29 45 / 12%);
}
.drawer-header {
  display: flex;
  min-height: 90px;
  align-items: center;
  gap: 15px;
  padding: 0 23px;
  border-bottom: 1px solid #e8ebf2;
}
.drawer-avatar {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  place-items: center;
  border-radius: 50%;
  background: #f0f1ff;
  color: #625cf2;
  font-size: 16px;
  font-weight: 600;
}
.drawer-identity {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 4px;
}
.drawer-identity strong {
  overflow: hidden;
  color: #202438;
  font-size: 14px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drawer-identity span {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #8290a6;
  font-size: 11px;
}
.drawer-identity svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
}
.icon-button {
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #69758b;
}
.icon-button:hover:not(:disabled) {
  background: #f2f3f8;
}
.icon-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
}
.drawer-content {
  flex: 1;
  overflow-y: auto;
  padding: 22px;
}
.detail-card {
  margin-bottom: 22px;
  padding: 15px 15px 9px;
  border: 1px solid #e0e5ef;
  border-radius: 12px;
}
.detail-card h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  color: #64728e;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.45px;
  text-transform: uppercase;
}
.detail-card h3 svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.detail-card dl {
  margin: 0;
}
.detail-card dl > div {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-top: 1px dashed #edf0f5;
}
.detail-card dl > div:first-child {
  border-top: 0;
}
.detail-card dt {
  color: #71809a;
  font-size: 12px;
}
.detail-card dd {
  margin: 0;
  color: #24283a;
  font-size: 12px;
  text-align: right;
}
.detail-card dd .role-badge {
  min-height: 20px;
}
.detail-card dd .status-badge {
  padding: 3px 8px;
  border-radius: 15px;
  background: #effbf3;
  font-size: 11px;
}
.detail-card dd .status-badge i {
  width: 6px;
  height: 6px;
}
.detail-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 15px;
  color: #7d8799;
  font-size: 12px;
}
.drawer-actions {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 18px 22px;
  border-top: 1px solid #e5e9f0;
}
.drawer-action-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.secondary-button {
  min-height: 36px;
  padding: 0 13px;
  border-color: #dfe4ed;
  background: #fff;
  color: #273047;
}
.secondary-button:hover:not(:disabled) {
  border-color: #c9c7ff;
  background: #fafaff;
}
.secondary-button svg,
.delete-user-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.delete-user-button {
  min-height: 37px;
  border-color: #ffc1c1;
  background: #fff;
  color: #ed5050;
}
.delete-user-button:hover {
  background: #fff5f5;
}

/* Dialogs */
.users-modal {
  width: min(480px, 100%);
  overflow: hidden;
  border: 0;
  border-radius: 14px;
}
.small-users-modal {
  width: min(460px, 100%);
  overflow: hidden;
  border: 0;
  border-radius: 14px;
}
.modal-form {
  display: flex;
  flex-direction: column;
}
.modal-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px 12px;
}
.modal-heading h2 {
  margin: 0;
  color: #202438;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.3px;
}
.modal-heading p {
  margin: 6px 0 0;
  color: #71809a;
  font-size: 12px;
}
.modal-fields {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 17px 24px 23px;
}
.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  color: #202438;
  font-size: 12px;
  font-weight: 600;
}
.form-field b {
  color: #e65757;
  font-weight: 600;
}
.form-field input,
.copy-url-row input {
  width: 100%;
  height: 43px;
  box-sizing: border-box;
  padding: 0 12px;
  border: 1px solid #dce2ed;
  border-radius: 8px;
  background: #fff;
  color: #22273a;
  font-size: 13px;
  font-weight: 400;
}
.form-field input::placeholder {
  color: #98a4b8;
}
.form-field input:focus,
.copy-url-row input:focus {
  border-color: #8d87ff;
  outline: 3px solid rgb(98 92 242 / 12%);
}
.form-field small {
  margin-top: -1px;
  color: #71809a;
  font-size: 11px;
  font-weight: 400;
}
.form-select-wrap {
  position: relative;
  display: block;
  height: 43px;
}
.form-select-wrap select {
  border-color: #dce2ed;
}
.form-error {
  margin: -4px 0 0;
  color: #c33f45;
  font-size: 12px;
}
.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 24px 20px;
  border-top: 1px solid #e7eaf1;
  background: #fafbfe;
}
.modal-footer .secondary-button,
.modal-footer .primary-button,
.modal-footer .danger-button {
  min-height: 39px;
}
.danger-button {
  min-height: 36px;
  padding: 0 14px;
  border-color: #f05252;
  background: #f05252;
  color: #fff;
}
.danger-button:hover:not(:disabled) {
  background: #d94343;
}
button:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}
.reset-warning {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  margin: 0;
  padding: 11px 12px;
  border: 1px solid #f6dfaa;
  border-radius: 8px;
  background: #fffaf0;
  color: #896322;
  font-size: 12px;
  line-height: 1.5;
}
.reset-warning svg {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.copy-url-row {
  display: flex;
  gap: 8px;
}
.copy-url-row input {
  min-width: 0;
}
.copy-url-row .secondary-button {
  flex: 0 0 auto;
}
.delete-warning {
  margin: 0;
  color: #667187;
  font-size: 13px;
  line-height: 1.6;
}
.delete-warning strong {
  color: #293047;
}

.users-toast {
  position: fixed;
  z-index: 30;
  top: 92px;
  right: 26px;
  display: flex;
  max-width: min(440px, calc(100vw - 32px));
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid #dcefe3;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 10px 32px rgb(28 36 56 / 13%);
  color: #34445a;
  font-size: 13px;
}
.toast-icon {
  display: grid;
  width: 21px;
  height: 21px;
  flex: 0 0 21px;
  place-items: center;
  border-radius: 50%;
  background: #e7f8ed;
  color: #278b51;
  font-weight: 700;
}
.toast--error {
  border-color: #f2d5d5;
}
.toast--error .toast-icon {
  background: #fff0f0;
  color: #c33f45;
}
.users-toast > button {
  margin-left: 8px;
  border: 0;
  background: transparent;
  color: #8290a6;
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
}
.toast-enter-active,
.toast-leave-active,
.drawer-enter-active,
.drawer-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .user-drawer,
.drawer-leave-to .user-drawer {
  transform: translateX(24px);
}
.user-drawer {
  transition: transform 180ms ease;
}

@media (max-width: 760px) {
  .users-heading {
    align-items: flex-start;
  }
  .users-heading h2 {
    font-size: 22px;
  }
  .users-toolbar {
    flex-wrap: wrap;
  }
  .users-search {
    flex: 1 1 100%;
    width: 100%;
  }
  .role-filter {
    flex: 0 0 148px;
  }
  .users-pagination {
    align-items: flex-start;
    flex-direction: column;
  }
  .users-table-card th,
  .users-table-card td {
    padding-right: 14px;
    padding-left: 14px;
  }
  .users-table-card table {
    min-width: 650px;
  }
}
@media (max-width: 480px) {
  .users-heading {
    flex-direction: column;
  }
  .create-user-button {
    align-self: stretch;
  }
  .drawer-header {
    padding: 0 16px;
  }
  .drawer-content,
  .drawer-actions {
    padding-right: 16px;
    padding-left: 16px;
  }
  .modal-heading,
  .modal-fields {
    padding-right: 18px;
    padding-left: 18px;
  }
  .modal-footer {
    padding-right: 18px;
    padding-left: 18px;
  }
  .users-pagination .pagination-controls {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
