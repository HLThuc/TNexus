<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import CreateDeviceOwnerSelect from '@/components/CreateDeviceOwnerSelect.vue'
import type { UserProfile } from '@/types/user'

const props = defineProps<{
  owners: UserProfile[]
  currentUserId: string
  isLoadingOwners: boolean
  ownerError: string
  isSaving: boolean
  error: string
}>()
const emit = defineEmits<{
  close: []
  requestOwners: []
  create: [payload: { name: string; userId: string; isCustom: boolean }]
}>()

const name = ref('')
const ownerId = ref(props.currentUserId)
const dashboardType = ref<'preset' | 'custom'>('preset')
const dialog = ref<HTMLElement | null>(null)
const canCreate = computed(() => Boolean(name.value.trim() && ownerId.value && !props.isSaving))
let previousOverflow = ''

watch(
  () => props.currentUserId,
  (id) => {
    if (!ownerId.value && id) ownerId.value = id
  },
)

function submit(): void {
  if (!canCreate.value) return
  emit('create', {
    name: name.value.trim(),
    userId: ownerId.value,
    isCustom: dashboardType.value === 'custom',
  })
}

function close(): void {
  if (!props.isSaving) emit('close')
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', handleKeydown)
  dialog.value?.focus()
  emit('requestOwners')
})
onUnmounted(() => {
  document.body.style.overflow = previousOverflow
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div class="dashboard-create-backdrop" @click.self="close">
      <section
        ref="dialog"
        class="dashboard-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-create-title"
        tabindex="-1"
      >
        <header class="dashboard-create-header">
          <span class="dashboard-create-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4" width="6" height="6" rx="1.5" />
              <rect x="14" y="4" width="6" height="6" rx="1.5" />
              <rect x="4" y="14" width="6" height="6" rx="1.5" />
              <rect x="14" y="14" width="6" height="6" rx="1.5" />
            </svg>
          </span>
          <div class="dashboard-create-heading">
            <h2 id="dashboard-create-title">Create dashboard</h2>
            <p>Name your dashboard and assign an owner.</p>
          </div>
          <button
            class="dashboard-create-close"
            type="button"
            aria-label="Close create dashboard dialog"
            :disabled="isSaving"
            @click="close"
          >
            ×
          </button>
        </header>

        <form class="dashboard-create-form" @submit.prevent="submit">
          <p v-if="error" class="dashboard-create-error" role="alert">{{ error }}</p>
          <label class="dashboard-create-field" for="dashboard-name">
            Dashboard name
            <input
              id="dashboard-name"
              v-model="name"
              maxlength="120"
              autocomplete="off"
              placeholder="Enter dashboard name"
              :disabled="isSaving"
              autofocus
            />
          </label>

          <CreateDeviceOwnerSelect
            v-model="ownerId"
            :users="owners"
            :is-loading="isLoadingOwners"
            :error="ownerError"
            label="Owner"
            hint="Choose the account that will own this dashboard."
            menu-placement="below"
            :show-admin-badge="false"
            id-prefix="create-dashboard-owner"
            @request-users="emit('requestOwners')"
          />

          <fieldset class="dashboard-type-field">
            <legend>Dashboard type</legend>
            <div class="dashboard-type-options">
              <button
                class="dashboard-type-option"
                :class="{ 'is-selected': dashboardType === 'preset' }"
                :aria-pressed="dashboardType === 'preset'"
                type="button"
                @click="dashboardType = 'preset'"
              >
                <span class="dashboard-type-radio"></span>
                <span
                  ><strong>Preset</strong><small>Interactive widgets and device data</small></span
                >
              </button>
              <button
                class="dashboard-type-option"
                :class="{ 'is-selected': dashboardType === 'custom' }"
                :aria-pressed="dashboardType === 'custom'"
                type="button"
                @click="dashboardType = 'custom'"
              >
                <span class="dashboard-type-radio"></span>
                <span><strong>Custom</strong><small>Build with sandboxed HTML</small></span>
              </button>
            </div>
          </fieldset>

          <footer class="dashboard-create-footer">
            <button
              class="dashboard-create-secondary"
              type="button"
              :disabled="isSaving"
              @click="close"
            >
              Cancel
            </button>
            <button class="dashboard-create-primary" type="submit" :disabled="!canCreate">
              {{ isSaving ? 'Creating…' : 'Create dashboard' }}
            </button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.dashboard-create-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 24px;
  background: rgb(23 27 43 / 48%);
  backdrop-filter: blur(3px);
}
.dashboard-create-modal {
  width: min(100%, 580px);
  overflow: visible;
  border: 1px solid rgb(221 224 231 / 85%);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 28px 72px rgb(25 28 44 / 30%);
  outline: none;
  animation: dashboard-modal-enter 160ms ease-out;
}
@keyframes dashboard-modal-enter {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.99);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
.dashboard-create-header {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 27px 27px 20px;
}
.dashboard-create-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #5147d9;
}
.dashboard-create-icon svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
}
.dashboard-create-heading {
  min-width: 0;
  flex: 1;
}
.dashboard-create-heading h2 {
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
}
.dashboard-create-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
}
.dashboard-create-close {
  width: 28px;
  height: 28px;
  margin: 1px -5px 0 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #727787;
  cursor: pointer;
  font-size: 24px;
}
.dashboard-create-close:hover:not(:disabled) {
  background: #f3f4f8;
  color: #202233;
}
.dashboard-create-form {
  display: grid;
  gap: 18px;
  padding: 14px 31px 0;
}
.dashboard-create-error {
  margin: 0;
  color: #b42318;
  font-size: 13px;
}
.dashboard-create-field {
  display: grid;
  gap: 8px;
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.dashboard-create-field input {
  box-sizing: border-box;
  width: 100%;
  height: 48px;
  padding: 0 15px;
  border: 1px solid #d9dce6;
  border-radius: 8px;
  outline: none;
  background: #f8fafc;
  color: #202233;
  font: inherit;
  font-size: 14px;
}
.dashboard-create-field input:focus {
  border-color: #5147d9;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 12%);
}
.dashboard-create-form :deep(.create-owner-field) {
  margin-top: 0;
}
.dashboard-create-type {
  min-width: 0;
}
.dashboard-type-field {
  display: grid;
  gap: 9px;
  margin: 0;
  padding: 0;
  border: 0;
}
.dashboard-type-field legend {
  margin-bottom: 9px;
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.dashboard-type-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.dashboard-type-option {
  display: flex;
  min-height: 64px;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #273248;
  cursor: pointer;
  text-align: left;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;
}
.dashboard-type-option:hover {
  border-color: #aaa5f5;
  transform: translateY(-1px);
}
.dashboard-type-option.is-selected {
  border-color: #6558ed;
  background: #f7f6ff;
  box-shadow: 0 0 0 2px rgb(81 71 217 / 8%);
}
.dashboard-type-radio {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  border: 1px solid #aeb5c4;
  border-radius: 50%;
}
.dashboard-type-option.is-selected .dashboard-type-radio {
  border: 4px solid #5147d9;
}
.dashboard-type-option > span:last-child {
  display: grid;
  gap: 3px;
}
.dashboard-type-option strong {
  font-size: 12px;
}
.dashboard-type-option small {
  color: #727787;
  font-size: 10px;
}
.dashboard-create-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin: 0 -31px;
  padding: 18px 31px;
  border-top: 1px solid #edf0f4;
}
.dashboard-create-footer button {
  min-width: 88px;
  height: 42px;
  padding: 0 18px;
  border: 1px solid #d8dce6;
  border-radius: 8px;
  background: #fff;
  color: #202233;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease;
}
.dashboard-create-footer button:hover:not(:disabled) {
  border-color: #aeb5c4;
  background: #f8fafc;
}
.dashboard-create-footer .dashboard-create-primary {
  min-width: 162px;
  border-color: #5147d9;
  background: #5147d9;
  color: #fff;
}
.dashboard-create-footer .dashboard-create-primary:hover:not(:disabled) {
  border-color: #4036c2;
  background: #4036c2;
}
.dashboard-create-close:focus-visible,
.dashboard-type-option:focus-visible,
.dashboard-create-footer button:focus-visible {
  outline: 3px solid rgb(81 71 217 / 30%);
  outline-offset: 2px;
}
.dashboard-create-footer button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
@media (max-width: 520px) {
  .dashboard-create-backdrop {
    padding: 12px;
  }
  .dashboard-create-header {
    padding: 20px 20px 14px;
  }
  .dashboard-create-form {
    padding: 12px 20px 0;
  }
  .dashboard-create-footer {
    margin: 0 -20px;
    padding: 16px 20px;
  }
  .dashboard-type-options {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
