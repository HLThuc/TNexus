<script setup lang="ts">
import { computed } from 'vue'
import type { useDeviceDetails } from '@/composables/useDeviceDetails'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { SelectOption } from '@/components/base/BaseSelect.vue'

const scopeOptions: SelectOption[] = [{ label: 'Latest Telemetry', value: 'TELEMETRY' }]
const props = defineProps<{ controller: ReturnType<typeof useDeviceDetails> }>()
const visibleTelemetry = computed(() => props.controller.visibleTelemetry)
const filteredTelemetry = computed(() => props.controller.filteredTelemetry)
const telemetryTotalPages = computed(() => props.controller.telemetryTotalPages)
const telemetryPageNumbers = computed(() => props.controller.telemetryPageNumbers)
const telemetryRangeStart = computed(() => props.controller.telemetryRangeStart)
const telemetryRangeEnd = computed(() => props.controller.telemetryRangeEnd)
function formatDate(value?: string | number): string {
  return props.controller.formatDate(value)
}
</script>

<template>
  <section class="telemetry-panel device-telemetry-tab" aria-label="Device telemetry">
    <div class="telemetry-toolbar">
      <label class="telemetry-view-field"
        ><span>Telemetry view</span
        ><BaseSelect :options="scopeOptions" model-value="TELEMETRY" placeholder="Latest Telemetry"
      /></label>
      <div class="attribute-tools telemetry-tools">
        <label class="attribute-search">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            v-model="controller.telemetryFilter"
            type="search"
            placeholder="Filter telemetry…"
            aria-label="Filter telemetry"
          />
        </label>
        <button class="attribute-add-button" type="button" @click="controller.openTelemetryEditor">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>Add
        </button>
      </div>
    </div>

    <p
      v-if="controller.telemetryError && !controller.telemetryDialogOpen"
      class="modal-error telemetry-error"
      role="alert"
    >
      {{ controller.telemetryError }}
    </p>

    <div class="attribute-table-wrap telemetry-table-wrap">
      <table class="attribute-table telemetry-table">
        <thead>
          <tr>
            <th scope="col">Metric name</th>
            <th scope="col">Value</th>
            <th scope="col">Timestamp</th>
            <th scope="col">Date time</th>
            <th scope="col" class="attribute-actions-heading">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="controller.isLoadingTelemetry">
            <td colspan="5">
              <div class="attribute-state" role="status">
                <span class="spinner" aria-hidden="true"></span>Loading telemetry…
              </div>
            </td>
          </tr>
          <template v-else>
            <tr v-for="point in visibleTelemetry" :key="point.metricName">
              <td class="telemetry-metric">{{ point.metricName }}</td>
              <td class="attribute-value" :title="controller.formatValue(point.value)">
                {{ controller.formatValue(point.value) || '—' }}
              </td>
              <td class="attribute-date">{{ point.timestamp ?? '—' }}</td>
              <td class="attribute-date">{{ formatDate(point.timestamp) }}</td>
              <td>
                <div class="attribute-row-actions">
                  <button
                    class="attribute-action"
                    type="button"
                    :aria-label="`View ${point.metricName} history`"
                    title="View history"
                    @click="controller.openTelemetryHistory(point)"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <circle cx="10" cy="10" r="7" />
                      <path d="M10 6v4l2.7 1.6" />
                    </svg>
                  </button>
                  <button
                    class="attribute-action"
                    type="button"
                    :aria-label="`Copy ${point.metricName} value`"
                    title="Copy value"
                    @click="controller.copyTelemetryValue(point.value)"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                      <path
                        d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                      />
                    </svg>
                  </button>
                </div>
              </td>
            </tr>
          </template>
          <tr v-if="!controller.isLoadingTelemetry && visibleTelemetry.length === 0">
            <td colspan="5">
              <div class="attribute-empty">
                <strong>{{
                  controller.telemetryFilter ? 'No matching telemetry' : 'No telemetry yet'
                }}</strong
                ><span>{{
                  controller.telemetryFilter
                    ? 'Try another metric name or value.'
                    : 'Telemetry points reported by this device will appear here.'
                }}</span>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="!controller.isLoadingTelemetry">
          <tr>
            <td colspan="5">
              <div class="attribute-table-footer">
                <span
                  >Showing
                  <strong>{{ telemetryRangeStart }}–{{ telemetryRangeEnd }}</strong>
                  of {{ filteredTelemetry.length }} telemetry points</span
                >
                <nav class="attribute-pagination" aria-label="Telemetry pages">
                  <button
                    type="button"
                    aria-label="Previous page"
                    :disabled="controller.telemetryPage <= 1"
                    @click="controller.telemetryPage--"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3-5 5 5 5" /></svg>
                  </button>
                  <button
                    v-for="pageNumber in telemetryPageNumbers"
                    :key="pageNumber"
                    type="button"
                    :class="{ 'is-current': pageNumber === controller.telemetryPage }"
                    :aria-current="pageNumber === controller.telemetryPage ? 'page' : undefined"
                    @click="controller.telemetryPage = pageNumber"
                  >
                    {{ pageNumber }}
                  </button>
                  <button
                    type="button"
                    aria-label="Next page"
                    :disabled="controller.telemetryPage >= telemetryTotalPages"
                    @click="controller.telemetryPage++"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                  </button>
                </nav>
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="attribute-info-banner" role="note">
      <span class="attribute-info-icon" aria-hidden="true">i</span>
      <p>
        Telemetry is usually reported by the physical device. Add submits a telemetry sample to this
        device; click the history icon to view time-series data.
      </p>
    </div>

    <div
      v-if="controller.telemetryDialogOpen"
      class="attribute-editor-backdrop"
      @click.self="controller.closeTelemetryEditor"
    >
      <form
        class="attribute-editor"
        role="dialog"
        aria-modal="true"
        aria-label="Add telemetry sample"
        @submit.prevent="controller.saveTelemetry"
      >
        <div class="attribute-editor-heading">
          <div>
            <h3>Add telemetry</h3>
            <p>Send a sample for {{ controller.device?.name || 'this device' }}</p>
          </div>
          <button
            type="button"
            aria-label="Close editor"
            :disabled="controller.isSavingTelemetry"
            @click="controller.closeTelemetryEditor"
          >
            ×
          </button>
        </div>
        <label class="attribute-editor-field"
          >Metric name<input
            :value="controller.telemetryKeyInput"
            @input="controller.setTelemetryKeyInput(($event.target as HTMLInputElement).value)"
            maxlength="64"
            autocomplete="off"
        /></label>
        <label class="attribute-editor-field"
          >Value <span>JSON or plain text</span
          ><textarea
            :value="controller.telemetryValueInput"
            @input="controller.setTelemetryValueInput(($event.target as HTMLTextAreaElement).value)"
            rows="5"
            placeholder='e.g. 27 or {"temperature":27}'
          />
        </label>
        <p v-if="controller.telemetryError" class="modal-error" role="alert">
          {{ controller.telemetryError }}
        </p>
        <div class="attribute-editor-actions">
          <button
            type="button"
            class="cancel-button"
            :disabled="controller.isSavingTelemetry"
            @click="controller.closeTelemetryEditor"
          >
            Cancel
          </button>
          <button type="submit" class="save-button" :disabled="controller.isSavingTelemetry">
            {{ controller.isSavingTelemetry ? 'Sending…' : 'Send telemetry' }}
          </button>
        </div>
      </form>
    </div>

    <div
      v-if="controller.historyPoint"
      class="attribute-editor-backdrop telemetry-history-backdrop"
      @click.self="controller.closeTelemetryHistory"
    >
      <section
        class="telemetry-history-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="`${controller.historyPoint.metricName} telemetry history`"
      >
        <div class="attribute-editor-heading">
          <div>
            <h3>{{ controller.historyPoint.metricName }} history</h3>
            <p>Telemetry samples for {{ controller.device?.name || 'this device' }}</p>
          </div>
          <button
            type="button"
            aria-label="Close history"
            :disabled="controller.isLoadingHistory"
            @click="controller.closeTelemetryHistory"
          >
            ×
          </button>
        </div>
        <form class="history-range" @submit.prevent="controller.loadTelemetryHistory">
          <label>Start<input v-model="controller.historyStartDate" type="datetime-local" /></label>
          <label>End<input v-model="controller.historyEndDate" type="datetime-local" /></label>
          <button class="save-button" type="submit" :disabled="controller.isLoadingHistory">
            {{ controller.isLoadingHistory ? 'Loading…' : 'Apply range' }}
          </button>
        </form>
        <p v-if="controller.historyError" class="modal-error" role="alert">
          {{ controller.historyError }}
        </p>
        <div class="history-table-wrap">
          <table class="history-table">
            <thead>
              <tr>
                <th scope="col">Value</th>
                <th scope="col">Timestamp</th>
                <th scope="col">Date time</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="controller.isLoadingHistory">
                <td colspan="3">
                  <div class="attribute-state" role="status">
                    <span class="spinner" aria-hidden="true"></span>Loading history…
                  </div>
                </td>
              </tr>
              <tr
                v-for="(point, index) in controller.historyPoints"
                :key="`${point.timestamp}-${index}`"
              >
                <td>{{ controller.formatValue(point.value) || '—' }}</td>
                <td>{{ point.timestamp ?? '—' }}</td>
                <td>{{ formatDate(point.timestamp) }}</td>
              </tr>
              <tr v-if="!controller.isLoadingHistory && controller.historyPoints.length === 0">
                <td colspan="3" class="history-empty">No history points in this time range.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="attribute-editor-actions">
          <button
            class="cancel-button"
            type="button"
            :disabled="controller.isLoadingHistory"
            @click="controller.closeTelemetryHistory"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  </section>
</template>
