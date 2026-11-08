<script setup lang="ts">
import UserSelect from '@/components/UserSelect.vue'
import type { useDeviceDetails } from '@/composables/useDeviceDetails'

const props = defineProps<{ controller: ReturnType<typeof useDeviceDetails> }>()
const emit = defineEmits<{ save: [] }>()

async function copyValue(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    props.controller.feedback = `${label} copied.`
  } catch {
    props.controller.feedback = `Unable to copy the ${label.toLowerCase()}.`
  }
  window.setTimeout(() => (props.controller.feedback = ''), 2400)
}
</script>

<template>
  <div class="device-general-tab">
    <p v-if="controller.errorMessage" class="modal-error" role="alert">
      {{ controller.errorMessage }}
    </p>
    <div v-if="controller.isLoading" class="modal-loading" role="status">
      <span class="spinner" aria-hidden="true"></span>Loading device details…
    </div>
    <div v-else-if="controller.device" class="general-form">
      <div class="form-column">
        <div class="field-group">
          <label for="device-name">Device name</label>
          <div class="input-shell">
            <input
              id="device-name"
              v-model="controller.deviceName"
              :disabled="!controller.isEditingName || controller.isSaving"
              maxlength="120"
              autocomplete="off"
            />
            <button
              class="field-action"
              type="button"
              :aria-label="
                controller.isEditingName ? 'Stop editing device name' : 'Edit device name'
              "
              @click="controller.isEditingName = !controller.isEditingName"
            >
              <svg v-if="!controller.isEditingName" viewBox="0 0 20 20" aria-hidden="true">
                <path d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z" />
              </svg>
              <svg v-else viewBox="0 0 20 20" aria-hidden="true">
                <path d="m5 10 3.2 3.2L15.5 6" />
              </svg>
            </button>
          </div>
        </div>

        <div class="field-group">
          <label for="device-id">Device ID</label>
          <div class="input-shell readonly-shell">
            <input id="device-id" :value="controller.device.id" readonly />
            <button
              class="field-action"
              type="button"
              aria-label="Copy device ID"
              @click="copyValue(controller.device.id, 'Device ID')"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                <path
                  d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                />
              </svg>
            </button>
          </div>
        </div>

        <div class="field-group token-group">
          <label for="device-token">Device token</label>
          <div class="input-shell readonly-shell">
            <input
              id="device-token"
              value="••••••••••••••••••••"
              readonly
              aria-label="Device token hidden"
            />
            <button
              class="field-action"
              type="button"
              aria-label="Copy device token"
              @click="copyValue(controller.device.token, 'Device token')"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                <path
                  d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                />
              </svg>
            </button>
          </div>
          <small>Keep this token private. Use the copy icon to copy the full token.</small>
        </div>

        <div class="owner-group">
          <div class="owner-label-line">
            <span class="owner-label">Owner</span>
            <span class="admin-badge">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.8 13 3.7v3.2c0 3.2-2.1 5.4-5 7.1-2.9-1.7-5-3.9-5-7.1V3.7L8 1.8Z" />
                <path d="m5.7 7.8 1.5 1.5 3.1-3.1" />
              </svg>
              Admins only
            </span>
          </div>
          <UserSelect
            v-model="controller.selectedOwnerId"
            :users="controller.ownerUsers"
            :is-loading="controller.isLoadingUsers"
            :error="controller.ownerError"
            :current-user-id="controller.device.userId"
            :disabled="controller.isSaving"
            @open="controller.loadOwnerUsers"
          />
          <small>Only admins can assign this device to another user.</small>
        </div>
      </div>

      <div class="help-column" aria-hidden="true">
        <p>
          <span class="info-icon">i</span>Name of the device, can be edited to identify this unit in
          dashboards.
        </p>
        <p>
          <span class="info-icon">i</span>Unique device identifier used for API endpoints and MQTT
          gateway routing.
        </p>
        <p>
          <span class="info-icon">i</span>Authentication token used by the device to securely
          connect and push data.
        </p>
        <p class="owner-help">
          <span class="info-icon">i</span>Designated owner with administration privileges over this
          device.
        </p>
      </div>
    </div>
  </div>
</template>
