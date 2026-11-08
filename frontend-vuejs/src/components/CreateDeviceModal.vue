<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import CreateDeviceOwnerSelect from '@/components/CreateDeviceOwnerSelect.vue'
import { useCreateDevice } from '@/composables/useCreateDevice'

const emit = defineEmits<{
  close: []
  created: []
}>()

const {
  deviceName,
  ownerUsers,
  selectedOwnerId,
  errorMessage,
  ownerError,
  isSaving,
  isLoadingUsers,
  loadCurrentUser,
  loadOwnerUsers,
  createDevice,
} = useCreateDevice()
const dialogElement = ref<HTMLElement | null>(null)
let previousBodyOverflow = ''

async function handleCreateDevice(): Promise<void> {
  if (await createDevice()) emit('created')
}

function close(): void {
  if (!isSaving.value) emit('close')
}

onMounted(() => {
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  dialogElement.value?.focus()
  void loadCurrentUser()
})
onUnmounted(() => {
  document.body.style.overflow = previousBodyOverflow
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

        <form class="create-device-form" @submit.prevent="handleCreateDevice">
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

          <CreateDeviceOwnerSelect
            v-model="selectedOwnerId"
            :users="ownerUsers"
            :is-loading="isLoadingUsers"
            :error="ownerError"
            @request-users="loadOwnerUsers"
          />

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
.create-device-field {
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
