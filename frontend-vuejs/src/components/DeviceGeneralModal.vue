<script setup lang="ts">
import { ref, watch } from 'vue'
import BaseModal from '@/components/base/BaseModal.vue'
import DeviceAttributesTab from '@/components/DeviceAttributesTab.vue'
import DeviceGeneralTab from '@/components/DeviceGeneralTab.vue'
import DeviceTelemetryTab from '@/components/DeviceTelemetryTab.vue'
import { useDeviceDetails } from '@/composables/useDeviceDetails'
import type { DeviceDetails } from '@/types/device'

const props = defineProps<{ deviceId: string }>()
const emit = defineEmits<{
  close: []
  saved: [device: Pick<DeviceDetails, 'id' | 'name' | 'status'>]
}>()

const controller = useDeviceDetails(props.deviceId)
const activeTab = ref<'general' | 'attributes' | 'telemetry'>('general')

watch([activeTab, () => controller.device], ([tab, device]) => {
  if (!device) return
  if (tab === 'attributes') void controller.loadAttributes()
  if (tab === 'telemetry') void controller.loadTelemetry()
})

async function saveChanges(): Promise<void> {
  const savedDevice = await controller.saveChanges()
  if (savedDevice) emit('saved', savedDevice)
}
</script>

<template>
  <BaseModal
    :title="controller.device ? `Device details: ${controller.device.name}` : 'Device details'"
    labelled-by="device-details-title"
    panel-class="device-modal"
    backdrop-class="device-modal-backdrop"
    :panel-style="{
      width: 'min(960px, 100%)',
      height: 'min(774px, calc(100vh - 56px))',
      maxHeight: 'calc(100vh - 56px)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }"
    @close="emit('close')"
  >
    <header class="modal-header">
      <span class="modal-device-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
          <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
          <path d="M7 7.5h.01M7 16.5h.01" />
        </svg>
      </span>
      <div class="modal-heading">
        <div class="title-line">
          <h2 id="device-details-title">{{ controller.device?.name || 'Device details' }}</h2>
          <span
            v-if="controller.device"
            class="device-state"
            :class="controller.isOnline ? 'online' : 'offline'"
            ><i aria-hidden="true"></i>{{ controller.isOnline ? 'Active' : 'Inactive' }}</span
          >
        </div>
        <p>Inspect device telemetry, server parameters, and live client telemetry attributes.</p>
      </div>
      <button
        class="close-button"
        type="button"
        aria-label="Close device details"
        @click="emit('close')"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
      </button>
    </header>

    <nav class="modal-tabs" aria-label="Device detail sections">
      <button
        class="tab-button"
        :class="{ 'is-active': activeTab === 'general' }"
        type="button"
        :aria-current="activeTab === 'general' ? 'page' : undefined"
        @click="activeTab = 'general'"
      >
        General
      </button>
      <button
        class="tab-button"
        :class="{ 'is-active': activeTab === 'attributes' }"
        type="button"
        :aria-current="activeTab === 'attributes' ? 'page' : undefined"
        @click="activeTab = 'attributes'"
      >
        Attributes
      </button>
      <button
        class="tab-button"
        :class="{ 'is-active': activeTab === 'telemetry' }"
        type="button"
        :aria-current="activeTab === 'telemetry' ? 'page' : undefined"
        @click="activeTab = 'telemetry'"
      >
        Telemetry
      </button>
      <button class="tab-button" type="button" disabled title="Coming soon">Alarms</button>
    </nav>

    <div class="modal-content">
      <DeviceGeneralTab v-if="activeTab === 'general'" :controller="controller" />
      <DeviceAttributesTab v-else-if="activeTab === 'attributes'" :controller="controller" />
      <DeviceTelemetryTab v-else :controller="controller" />
    </div>

    <footer v-if="activeTab === 'general'" class="modal-footer">
      <span class="feedback-message" role="status">{{
        controller.feedback || controller.statusMessage
      }}</span>
      <div class="footer-actions">
        <button class="cancel-button" type="button" @click="emit('close')">Cancel</button>
        <button
          class="save-button"
          type="button"
          :disabled="controller.isLoading || controller.isSaving || !controller.hasChanges"
          @click="saveChanges"
        >
          {{ controller.isSaving ? 'Saving…' : 'Save changes' }}
        </button>
      </div>
    </footer>
    <footer v-else-if="activeTab === 'attributes'" class="modal-footer attributes-footer">
      <span class="feedback-message" role="status">{{ controller.attributeNotice }}</span>
      <div class="footer-actions">
        <button class="cancel-button" type="button" @click="emit('close')">Close</button>
        <button
          class="save-button"
          type="button"
          :disabled="controller.isLoadingAttributes"
          @click="controller.loadAttributes"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M16 8a6 6 0 0 0-10-3L4 7m0-4v4h4M4 12a6 6 0 0 0 10 3l2-2m0 4v-4h-4" />
          </svg>
          {{ controller.isLoadingAttributes ? 'Refreshing…' : 'Refresh Data' }}
        </button>
      </div>
    </footer>
    <footer v-else class="modal-footer attributes-footer">
      <span class="feedback-message" role="status">{{ controller.telemetryNotice }}</span>
      <div class="footer-actions">
        <button class="cancel-button" type="button" @click="emit('close')">Close</button>
        <button
          class="save-button"
          type="button"
          :disabled="controller.isLoadingTelemetry"
          @click="controller.loadTelemetry"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M16 8a6 6 0 0 0-10-3L4 7m0-4v4h4M4 12a6 6 0 0 0 10 3l2-2m0 4v-4h-4" />
          </svg>
          {{ controller.isLoadingTelemetry ? 'Refreshing…' : 'Refresh Data' }}
        </button>
      </div>
    </footer>
  </BaseModal>
</template>

<style>
.modal-backdrop,
.dialog-backdrop.device-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 28px;
  background: rgb(25 28 42 / 42%);
  backdrop-filter: blur(2px);
}
.device-modal {
  display: flex;
  width: min(960px, 100%);
  height: min(774px, calc(100vh - 56px));
  max-height: calc(100vh - 56px);
  box-sizing: border-box;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.modal-header {
  display: flex;
  min-height: 88px;
  align-items: center;
  gap: 18px;
  padding: 22px 28px;
}
.modal-device-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
}
.modal-device-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.modal-heading {
  min-width: 0;
  flex: 1;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 12px;
}
.title-line h2 {
  overflow: hidden;
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.35px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-state {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border-radius: 12px;
  background: #f3f4f7;
  color: #727787;
  font-size: 12px;
}
.device-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #727787;
}
.device-state.online {
  background: #edf8f2;
  color: #557366;
}
.device-state.online i {
  background: #10b981;
}
.modal-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
}
.close-button,
.field-action {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.close-button {
  width: 32px;
  height: 32px;
  margin-left: auto;
}
.close-button:hover,
.field-action:hover {
  color: #4f46c7;
}
.close-button svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.modal-tabs {
  display: flex;
  min-height: 59px;
  align-items: stretch;
  gap: 8px;
  padding: 0 28px;
  border-bottom: 1px solid #edeef3;
}
.tab-button {
  position: relative;
  min-width: 84px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #727787;
  font-size: 14px;
  font-weight: 500;
}
.tab-button.is-active {
  color: #4f46c7;
  font-weight: 600;
}
.tab-button.is-active::after {
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2px;
  background: #4f46c7;
  content: '';
}
.tab-button:disabled {
  cursor: not-allowed;
  opacity: 1;
}
.modal-content {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 28px;
}
.general-form {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(250px, 0.9fr);
  gap: 28px;
}
.attributes-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.telemetry-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.telemetry-toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}
.telemetry-view-field {
  display: grid;
  width: min(256px, 100%);
  gap: 7px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.45px;
  text-transform: uppercase;
}
.telemetry-view-field select {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  letter-spacing: normal;
  text-transform: none;
  box-shadow: 0 1px 2px rgb(22 24 38 / 5%);
}
.telemetry-view-field select:focus {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.telemetry-tools {
  align-items: center;
}
.telemetry-error {
  margin: -7px 0 -7px;
}
.telemetry-table-wrap {
  height: 310px;
}
.telemetry-table tbody {
  height: 217px;
}
.telemetry-table .telemetry-metric {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.telemetry-table td:nth-child(3),
.telemetry-table td:nth-child(4) {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  white-space: nowrap;
}
.telemetry-history-dialog {
  width: min(720px, 100%);
  max-height: min(640px, calc(100vh - 40px));
  overflow-y: auto;
  padding: 24px;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.history-range {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  margin-bottom: 16px;
}
.history-range label {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 6px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
}
.history-range input {
  width: 100%;
  min-width: 0;
  height: 40px;
  box-sizing: border-box;
  padding: 0 9px;
  border: 1px solid #d5dae5;
  border-radius: 7px;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.history-range input:focus {
  border-color: #645ce0;
  outline: 0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.history-range .save-button {
  min-height: 40px;
  padding: 0 14px;
  white-space: nowrap;
}
.history-table-wrap {
  max-height: 310px;
  overflow: auto;
  border: 1px solid #d5dae5;
  border-radius: 8px;
}
.history-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.history-table th {
  position: sticky;
  top: 0;
  height: 40px;
  padding: 0 12px;
  background: #f8fafc;
  color: #727787;
  font-size: 11px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
}
.history-table td {
  height: 44px;
  padding: 0 12px;
  border-top: 1px solid #edeef3;
  color: #596078;
  font-size: 12px;
}
.history-table td:nth-child(2),
.history-table td:nth-child(3) {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
.history-table .history-empty {
  height: 100px;
  color: #727787;
  text-align: center;
}
.telemetry-history-dialog .attribute-editor-actions {
  margin-top: 16px;
}
.attributes-toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}
.scope-field {
  display: grid;
  width: min(256px, 100%);
  gap: 7px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.45px;
  text-transform: uppercase;
}
.scope-field select {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  letter-spacing: normal;
  text-transform: none;
  box-shadow: 0 1px 2px rgb(22 24 38 / 5%);
}
.scope-field select:focus,
.attribute-search:focus-within {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.attribute-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.attribute-search {
  display: flex;
  width: 256px;
  height: 44px;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #f7f8ff;
}
.attribute-search svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.attribute-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.attribute-search input::placeholder {
  color: #8d98ad;
}
.attribute-add-button {
  display: inline-flex;
  min-width: 76px;
  height: 44px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid rgb(79 70 199 / 20%);
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.attribute-add-button:hover {
  background: #e8e6fb;
}
.attribute-add-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.6;
}
.attribute-error {
  margin: -7px 0 -7px;
}
.attribute-table-wrap {
  height: 310px;
  overflow: hidden;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.attribute-table {
  display: block;
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.attribute-table thead,
.attribute-table tfoot {
  display: table;
  width: 100%;
  table-layout: fixed;
}
.attribute-table tbody {
  display: block;
  height: 217px;
  overflow: hidden;
}
.attribute-table tbody tr {
  display: table;
  width: 100%;
  table-layout: fixed;
}
.attribute-table th {
  height: 42px;
  padding: 0 16px;
  background: #f8fafc;
  color: #727787;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.45px;
  text-align: left;
  text-transform: uppercase;
}
.attribute-table td {
  height: 53px;
  box-sizing: border-box;
  max-width: 0;
  padding: 10px 16px;
  border-top: 1px solid #edeef3;
  color: #596078;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table th:nth-child(1),
.attribute-table tbody td:nth-child(1) {
  width: 20%;
}
.attribute-table th:nth-child(2),
.attribute-table tbody td:nth-child(2) {
  width: 30%;
}
.attribute-table th:nth-child(3),
.attribute-table th:nth-child(4),
.attribute-table tbody td:nth-child(3),
.attribute-table tbody td:nth-child(4) {
  width: 20%;
}
.attribute-table th:nth-child(5),
.attribute-table tbody td:nth-child(5) {
  width: 10%;
}
.attribute-table th:nth-child(5) {
  text-align: center;
}
.attribute-table .attribute-key {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table .attribute-value {
  overflow: hidden;
  color: #171b2b;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table .attribute-date {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  white-space: nowrap;
}
.attribute-actions-heading {
  text-align: center;
}
.attribute-row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.attribute-action {
  display: grid;
  width: 25px;
  height: 28px;
  place-items: center;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.attribute-action:hover {
  color: #4f46c7;
}
.attribute-action svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
}
.attribute-action.delete-attribute-action:hover {
  color: #b42318;
}
.attribute-table tfoot td {
  height: 49px;
  padding: 0 16px;
  background: #fafafc;
  color: #727787;
  font-size: 12px;
}
.attribute-table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.attribute-table-footer strong {
  color: #202233;
  font-weight: 600;
}
.attribute-pagination {
  display: flex;
  align-items: center;
  gap: 4px;
}
.attribute-pagination button {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: #596078;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.attribute-pagination button:hover:not(:disabled),
.attribute-pagination button.is-current {
  border-color: rgb(79 70 199 / 22%);
  background: #f0effb;
  color: #4f46c7;
}
.attribute-pagination button:disabled {
  color: #a4a8b4;
  cursor: not-allowed;
}
.attribute-pagination svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
}
.attribute-state,
.attribute-empty {
  display: flex;
  min-height: 170px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  font-size: 13px;
}
.attribute-empty {
  flex-direction: column;
  gap: 6px;
}
.attribute-empty strong {
  color: #202233;
  font-size: 14px;
}
.attribute-empty span {
  color: #727787;
  font-size: 12px;
}
.attribute-info-banner {
  display: flex;
  min-height: 65px;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid rgb(79 70 199 / 15%);
  border-radius: 8px;
  background: rgb(240 239 251 / 60%);
  color: #596078;
}
.attribute-info-icon {
  display: grid;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  place-items: center;
  border: 1.4px solid #4f46c7;
  border-radius: 50%;
  color: #4f46c7;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 600;
}
.attribute-info-banner p {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}
.attribute-editor-backdrop {
  position: fixed;
  z-index: 40;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(25 28 42 / 42%);
  backdrop-filter: blur(2px);
}
.attribute-editor {
  width: min(480px, 100%);
  padding: 24px;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.attribute-editor-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 22px;
}
.attribute-editor-heading h3 {
  margin: 0;
  color: #202233;
  font-size: 18px;
}
.attribute-editor-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 12px;
  text-transform: capitalize;
}
.attribute-editor-heading > button {
  width: 28px;
  height: 28px;
  border: 0;
  background: transparent;
  color: #727787;
  font-size: 23px;
  cursor: pointer;
}
.attribute-editor-field {
  display: grid;
  gap: 8px;
  margin-top: 16px;
  color: #202233;
  font-size: 13px;
  font-weight: 600;
}
.attribute-editor-field > span {
  display: inline;
  color: #727787;
  font-size: 11px;
  font-weight: 400;
}
.attribute-editor-field input,
.attribute-editor-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 11px 12px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 13px;
}
.attribute-editor-field input:focus,
.attribute-editor-field textarea:focus {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.attribute-editor-field input:disabled {
  background: #f8fafc;
  color: #727787;
}
.attribute-editor-field textarea {
  min-height: 112px;
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.attribute-editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}
.attribute-editor-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}
.attributes-footer .save-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.attributes-footer .save-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.form-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.field-group label,
.owner-label-line > label,
.owner-label-line > .owner-label {
  display: block;
  margin-bottom: 9px;
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.input-shell {
  display: flex;
  height: 48px;
  align-items: center;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #f8fafc;
}
.input-shell:focus-within {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.input-shell input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 16px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font-size: 14px;
}
.input-shell input:disabled {
  opacity: 1;
  color: #202233;
  -webkit-text-fill-color: #202233;
}
.readonly-shell input {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
}
.field-action {
  width: 44px;
  height: 42px;
}
.field-action svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.55;
}
.token-group small,
.owner-group > small {
  display: block;
  margin-top: 8px;
  color: #727787;
  font-size: 12px;
}
.owner-group {
  margin-top: 1px;
  padding-top: 24px;
  border-top: 1px solid #edeef3;
}
.owner-label-line {
  display: flex;
  min-height: 20px;
  align-items: center;
  gap: 10px;
  margin-bottom: 9px;
}
.owner-label-line > label {
  margin: 0;
}
.admin-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 4px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
}
.admin-badge svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.3;
}
.owner-select-wrap {
  position: relative;
  min-height: 66px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.owner-select-wrap.is-open {
  border-color: #4f46c7;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 14%);
}
.owner-trigger {
  display: flex;
  width: 100%;
  min-height: 64px;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.owner-trigger:disabled {
  cursor: not-allowed;
}
.owner-menu {
  position: absolute;
  z-index: 8;
  right: -1px;
  bottom: calc(100% + 8px);
  left: -1px;
  overflow: hidden;
  border: 1px solid #d5dae5;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 34px rgb(22 24 38 / 18%);
}
.owner-search-wrap {
  display: flex;
  height: 54px;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-bottom: 1px solid #edeef3;
  background: #fcfcfd;
}
.owner-search-wrap svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.owner-search-wrap input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid #4f46c7;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.owner-search-wrap input::placeholder {
  color: #727787;
}
.owner-options {
  display: grid;
  max-height: 225px;
  gap: 2px;
  overflow-y: auto;
  padding: 6px;
}
.owner-option {
  display: flex;
  min-width: 0;
  min-height: 54px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #202233;
  text-align: left;
  cursor: pointer;
}
.owner-option:hover,
.owner-option.is-selected {
  background: #f0effb;
}
.owner-option .owner-avatar {
  width: 32px;
  height: 32px;
  background: #f0effb;
  color: #4f46c7;
}
.owner-option.avatar-tone-1 .owner-avatar {
  background: #f3e8ff;
  color: #9333ea;
}
.owner-option.avatar-tone-2 .owner-avatar {
  background: #d1fae5;
  color: #047857;
}
.owner-option.avatar-tone-3 .owner-avatar {
  background: #fef3c7;
  color: #b45309;
}
.owner-option .owner-copy {
  flex: 1;
}
.owner-option .owner-copy strong {
  font-size: 12px;
  font-weight: 600;
}
.owner-option .owner-copy small {
  font-size: 11px;
}
.owner-current-badge {
  padding: 3px 6px;
  border: 1px solid rgb(79 70 199 / 18%);
  border-radius: 4px;
  background: #fff;
  color: #4f46c7;
  font-size: 10px;
}
.owner-role-label {
  color: #727787;
  font-size: 11px;
}
.owner-option-check {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #4f46c7;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.owner-list-message {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  color: #727787;
  font-size: 12px;
}
.owner-list-message .spinner {
  width: 14px;
  height: 14px;
}
.owner-avatar {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
  font-weight: 600;
}
.owner-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.owner-copy strong {
  overflow: hidden;
  color: #202233;
  font-size: 14px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.owner-copy small {
  color: #727787;
  font-size: 12px;
}
.owner-chevron {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  margin-left: auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.help-column {
  display: flex;
  flex-direction: column;
  gap: 49px;
  padding-top: 25px;
}
.help-column p {
  display: flex;
  box-sizing: border-box;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.help-column .owner-help {
  min-height: 141px;
  margin-top: 6px;
  padding-top: 30px;
  border-top: 1px solid #edeef3;
}
.info-icon {
  display: inline-grid;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  place-items: center;
  border: 1.5px solid #727787;
  border-radius: 50%;
  color: #727787;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
.modal-loading {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  font-size: 14px;
}
.spinner {
  width: 18px;
  height: 18px;
  border: 2px solid #e4e3f3;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}
.modal-error {
  margin: 0 0 18px;
  padding: 10px 12px;
  border-radius: 6px;
  background: #fff2f0;
  color: #b42318;
  font-size: 13px;
}
.modal-footer {
  display: flex;
  min-height: 82px;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.feedback-message {
  color: #23845b;
  font-size: 13px;
}
.footer-actions {
  display: flex;
  gap: 12px;
  margin-left: auto;
}
.cancel-button,
.save-button {
  min-height: 42px;
  padding: 0 20px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.cancel-button {
  border: 1px solid #d5dae5;
  background: #fff;
  color: #202233;
}
.save-button {
  border: 1px solid #4f46c7;
  background: #4f46c7;
  color: #fff;
  font-weight: 600;
}
.save-button:disabled {
  border-color: #aaa6e6;
  background: #aaa6e6;
  cursor: not-allowed;
}
.cancel-button:hover {
  border-color: #aaa6e6;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 700px) {
  .modal-backdrop,
  .dialog-backdrop.device-modal-backdrop {
    place-items: start center;
    padding: 14px;
  }
  .device-modal {
    height: calc(100vh - 28px);
    max-height: calc(100vh - 28px);
  }
  .modal-header {
    gap: 12px;
    padding: 18px;
  }
  .title-line h2 {
    font-size: 17px;
  }
  .modal-heading p {
    font-size: 12px;
  }
  .modal-tabs {
    gap: 0;
    overflow-x: auto;
    padding: 0 14px;
  }
  .tab-button {
    min-width: 76px;
    padding: 0 10px;
    font-size: 13px;
  }
  .modal-content {
    padding: 20px 18px;
  }
  .attributes-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 14px;
  }
  .telemetry-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 14px;
  }
  .scope-field {
    width: 100%;
  }
  .telemetry-view-field {
    width: 100%;
  }
  .attribute-tools {
    width: 100%;
  }
  .attribute-search {
    width: auto;
    flex: 1;
  }
  .attribute-table-wrap {
    overflow-x: auto;
  }
  .attribute-table {
    min-width: 760px;
  }
  .attribute-info-banner {
    align-items: flex-start;
  }
  .history-range {
    flex-wrap: wrap;
  }
  .history-range label {
    flex-basis: calc(50% - 6px);
  }
  .general-form {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .help-column {
    display: none;
  }
  .modal-footer {
    min-height: 70px;
    padding: 12px 18px;
  }
}
@media (max-width: 420px) {
  .modal-device-icon {
    width: 38px;
    height: 38px;
  }
  .device-state {
    padding: 3px 7px;
    font-size: 11px;
  }
  .footer-actions {
    gap: 8px;
  }
  .cancel-button,
  .save-button {
    padding: 0 12px;
    font-size: 13px;
  }
  .attribute-table-footer {
    align-items: flex-start;
    flex-direction: column;
    padding: 10px 0;
  }
  .attribute-editor {
    padding: 18px;
  }
  .telemetry-history-dialog {
    padding: 18px;
  }
  .history-range label {
    flex-basis: 100%;
  }
  .history-range .save-button {
    width: 100%;
  }
}
</style>
