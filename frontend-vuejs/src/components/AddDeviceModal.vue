<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { apiRequest } from '@/services/api'

const emit = defineEmits<{
  close: []
  created: []
}>()

const deviceName = ref('')
const errorMessage = ref('')
const isSaving = ref(false)
const dialogElement = ref<HTMLElement | null>(null)

async function createDevice(): Promise<void> {
  const name = deviceName.value.trim()
  if (!name) {
    errorMessage.value = 'Enter a device name to continue.'
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    await apiRequest('/devices', {
      method: 'POST',
      body: JSON.stringify({ name }),
    })
    emit('created')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to add this device.'
  } finally {
    isSaving.value = false
  }
}

function close(): void {
  if (!isSaving.value) emit('close')
}

const previousBodyOverflow = document.body.style.overflow
onMounted(() => {
  document.body.style.overflow = 'hidden'
  dialogElement.value?.focus()
})
onUnmounted(() => {
  document.body.style.overflow = previousBodyOverflow
})
</script>

<template>
  <Teleport to="body">
    <div class="add-device-backdrop" @click.self="close" @keydown.esc.stop.prevent="close">
      <section
        ref="dialogElement"
        class="add-device-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-device-title"
        tabindex="-1"
      >
        <header class="add-device-header">
          <span class="add-device-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
              <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
              <path d="M7 7.5h.01M7 16.5h.01" />
            </svg>
          </span>
          <div class="add-device-heading">
            <h2 id="add-device-title">Add device</h2>
            <p>Create a device to connect it to your workspace.</p>
          </div>
          <button
            class="add-device-close"
            type="button"
            aria-label="Close add device dialog"
            :disabled="isSaving"
            @click="close"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>

        <form class="add-device-form" @submit.prevent="createDevice">
          <p v-if="errorMessage" class="add-device-error" role="alert">{{ errorMessage }}</p>
          <div class="add-device-field-row">
            <div class="add-device-field">
              <label for="new-device-name">Device name</label>
              <input
                id="new-device-name"
                v-model="deviceName"
                type="text"
                maxlength="120"
                autocomplete="off"
                placeholder="e.g. Industrial Gateway GW-402"
                :disabled="isSaving"
                autofocus
              />
              <span class="field-hint">Choose a clear name so you can identify this device.</span>
            </div>
            <p class="field-description">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="7" />
                <path d="M10 9v4m0-7h.01" />
              </svg>
              A unique name helps you recognize this device in your dashboards.
            </p>
          </div>
          <footer class="add-device-footer">
            <button class="secondary-button" type="button" :disabled="isSaving" @click="close">
              Cancel
            </button>
            <button class="primary-button" type="submit" :disabled="isSaving || !deviceName.trim()">
              {{ isSaving ? 'Adding…' : 'Add device' }}
            </button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.add-device-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 24px;
  background: rgb(28 30 47 / 35%);
  backdrop-filter: blur(2px);
}
.add-device-modal {
  width: min(100%, 720px);
  overflow: hidden;
  border: 1px solid #d9dce6;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 54px rgb(25 28 44 / 22%);
  outline: none;
}
.add-device-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 28px;
}
.add-device-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 9px;
  background: #f0effb;
  color: #4f46c7;
}
.add-device-icon svg {
  width: 21px;
  height: 21px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.add-device-heading {
  min-width: 0;
  flex: 1;
}
.add-device-heading h2 {
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.3px;
}
.add-device-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.5;
}
.add-device-close {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.add-device-close:hover:not(:disabled) {
  background: #f3f4f7;
  color: #34364a;
}
.add-device-close:disabled {
  cursor: wait;
  opacity: 0.5;
}
.add-device-close svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.add-device-form {
  padding: 24px 32px 0;
  border-top: 1px solid #edeef3;
}
.add-device-field-row {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(190px, 0.85fr);
  align-items: center;
  gap: 32px;
  min-height: 124px;
}
.add-device-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
}
.add-device-field label {
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.add-device-field input {
  width: 100%;
  height: 48px;
  box-sizing: border-box;
  padding: 0 15px;
  border: 1px solid #d9dce6;
  border-radius: 8px;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 14px;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease;
}
.add-device-field input::placeholder {
  color: #a0a4b1;
}
.add-device-field input:focus {
  border-color: #7770d5;
  outline: none;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.add-device-field input:disabled {
  background: #f7f8fb;
}
.field-hint {
  color: #727787;
  font-size: 12px;
  line-height: 1.45;
}
.field-description {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 18px 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.field-description svg {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  margin-top: 2px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.add-device-error {
  margin: 0 0 14px;
  color: #b42318;
  font-size: 13px;
}
.add-device-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin: 0 -32px;
  padding: 20px 32px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.secondary-button,
.primary-button {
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
.secondary-button {
  border: 1px solid #d9dce6;
  background: #fff;
  color: #202233;
}
.secondary-button:hover:not(:disabled) {
  background: #f7f8fb;
}
.primary-button {
  border: 1px solid #4f46c7;
  background: #4f46c7;
  color: #fff;
}
.primary-button:hover:not(:disabled) {
  background: #433bb6;
}
.secondary-button:disabled,
.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.secondary-button:focus-visible,
.primary-button:focus-visible,
.add-device-close:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
@media (max-width: 620px) {
  .add-device-backdrop {
    align-items: start;
    padding: 14px;
  }
  .add-device-header {
    gap: 12px;
    padding: 20px;
  }
  .add-device-form {
    padding: 20px 20px 0;
  }
  .add-device-field-row {
    grid-template-columns: 1fr;
    gap: 4px;
    padding-bottom: 16px;
  }
  .field-description {
    margin: 8px 0;
  }
  .add-device-footer {
    margin: 0 -20px;
    padding: 16px 20px;
  }
}
</style>
