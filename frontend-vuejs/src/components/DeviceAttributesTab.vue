<script setup lang="ts">
import { computed, ref } from 'vue'
import type { useDeviceDetails } from '@/composables/useDeviceDetails'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { SelectOption } from '@/components/base/BaseSelect.vue'
import type { DeviceAttribute } from '@/types/device'

const scopeOptions: SelectOption[] = [
  { label: 'Client Attributes', value: 'CLIENT' },
  { label: 'Server Attributes', value: 'SERVER' },
  { label: 'Shared Attributes', value: 'SHARED' },
]

const props = defineProps<{ controller: ReturnType<typeof useDeviceDetails> }>()
const visibleAttributes = computed(() => props.controller.visibleAttributes)
const filteredAttributes = computed(() => props.controller.filteredAttributes)
const attributeTotalPages = computed(() => props.controller.attributeTotalPages)
const attributePageNumbers = computed(() => props.controller.attributePageNumbers)
const attributeRangeStart = computed(() => props.controller.attributeRangeStart)
const attributeRangeEnd = computed(() => props.controller.attributeRangeEnd)
const pendingDeleteAttribute = ref<DeviceAttribute | null>(null)
const attributeDeleteError = ref('')

function requestAttributeDelete(attribute: DeviceAttribute): void {
  attributeDeleteError.value = ''
  pendingDeleteAttribute.value = attribute
}

function closeAttributeDeleteConfirmation(): void {
  if (props.controller.isDeletingAttribute) return
  pendingDeleteAttribute.value = null
  attributeDeleteError.value = ''
}

async function confirmAttributeDelete(): Promise<void> {
  const attribute = pendingDeleteAttribute.value
  if (!attribute) return

  if (await props.controller.deleteAttribute(attribute)) {
    pendingDeleteAttribute.value = null
  } else {
    attributeDeleteError.value = props.controller.attributeError
  }
}

function formatDate(value?: string | number): string {
  return props.controller.formatDate(value)
}
</script>

<template>
  <section class="attributes-panel device-attributes-tab" aria-label="Device attributes">
    <div class="attributes-toolbar">
      <label class="scope-field">
        <span>Attribute scope</span>
        <BaseSelect
          :model-value="controller.attributeScope"
          :options="scopeOptions"
          placeholder="Select scope"
          @update:model-value="controller.changeAttributeScope"
        />
      </label>
      <div class="attribute-tools">
        <label class="attribute-search">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input v-model="controller.attributeFilter" type="search" placeholder="Filter metrics…" />
        </label>
        <button
          class="attribute-add-button"
          type="button"
          @click="controller.openAttributeEditor()"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>Add
        </button>
      </div>
    </div>

    <p
      v-if="controller.attributeError && !controller.attributeDialogMode && !pendingDeleteAttribute"
      class="modal-error attribute-error"
      role="alert"
    >
      {{ controller.attributeError }}
    </p>

    <div class="attribute-table-wrap">
      <table class="attribute-table">
        <thead>
          <tr>
            <th scope="col">Metric name</th>
            <th scope="col">Value</th>
            <th scope="col">Create time</th>
            <th scope="col">Last update</th>
            <th scope="col" class="attribute-actions-heading">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="controller.isLoadingAttributes">
            <td colspan="5">
              <div class="attribute-state" role="status">
                <span class="spinner" aria-hidden="true"></span>Loading attributes…
              </div>
            </td>
          </tr>
          <template v-else>
            <tr v-for="attribute in visibleAttributes" :key="attribute.key">
              <td class="attribute-key">{{ attribute.key }}</td>
              <td class="attribute-value" :title="controller.formatValue(attribute.value)">
                {{ controller.formatValue(attribute.value) || '—' }}
              </td>
              <td class="attribute-date">{{ formatDate(attribute.createdAt) }}</td>
              <td class="attribute-date">{{ formatDate(attribute.updatedAt) }}</td>
              <td>
                <div class="attribute-row-actions">
                  <button
                    class="attribute-action"
                    type="button"
                    :aria-label="`Copy ${attribute.key} value`"
                    title="Copy value"
                    @click="controller.copyAttributeValue(attribute.value)"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                      <path
                        d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                      />
                    </svg>
                  </button>
                  <button
                    class="attribute-action"
                    type="button"
                    :aria-label="`Edit ${attribute.key}`"
                    title="Edit attribute"
                    @click="controller.openAttributeEditor(attribute)"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path
                        d="M11.5 4.5 15.5 8.5M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z"
                      />
                    </svg>
                  </button>
                  <button
                    class="attribute-action delete-attribute-action"
                    type="button"
                    :aria-label="`Delete ${attribute.key}`"
                    title="Delete attribute"
                    @click="requestAttributeDelete(attribute)"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M4.5 6h11M8 6V4.5h4V6m2.5 0-.7 10H6.2L5.5 6m3 3v4m3-4v4" />
                    </svg>
                  </button>
                </div>
              </td>
            </tr>
          </template>
          <tr v-if="!controller.isLoadingAttributes && visibleAttributes.length === 0">
            <td colspan="5">
              <div class="attribute-empty">
                <strong>{{
                  controller.attributeFilter ? 'No matching attributes' : 'No attributes yet'
                }}</strong
                ><span>{{
                  controller.attributeFilter
                    ? 'Try another metric name or value.'
                    : 'Attributes for this scope will appear here.'
                }}</span>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="!controller.isLoadingAttributes">
          <tr>
            <td colspan="5">
              <div class="attribute-table-footer">
                <span
                  >Showing
                  <strong>{{ attributeRangeStart }}–{{ attributeRangeEnd }}</strong>
                  of {{ filteredAttributes.length }} attributes</span
                >
                <nav class="attribute-pagination" aria-label="Attribute pages">
                  <button
                    type="button"
                    aria-label="Previous page"
                    :disabled="controller.attributePage <= 1"
                    @click="controller.attributePage--"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 3-5 5 5 5" /></svg>
                  </button>
                  <button
                    v-for="pageNumber in attributePageNumbers"
                    :key="pageNumber"
                    type="button"
                    :class="{ 'is-current': pageNumber === controller.attributePage }"
                    :aria-current="pageNumber === controller.attributePage ? 'page' : undefined"
                    @click="controller.attributePage = pageNumber"
                  >
                    {{ pageNumber }}
                  </button>
                  <button
                    type="button"
                    aria-label="Next page"
                    :disabled="controller.attributePage >= attributeTotalPages"
                    @click="controller.attributePage++"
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
      <p>{{ controller.attributeScopeHelp }}</p>
    </div>

    <div
      v-if="controller.attributeDialogMode"
      class="attribute-editor-backdrop"
      @click.self="controller.closeAttributeEditor"
    >
      <form class="attribute-editor" @submit.prevent="controller.saveAttribute">
        <div class="attribute-editor-heading">
          <div>
            <h3>
              {{ controller.attributeDialogMode === 'create' ? 'Add attribute' : 'Edit attribute' }}
            </h3>
            <p>
              {{ controller.attributeScope.toLowerCase() }} attribute for
              {{ controller.device?.name || 'this device' }}
            </p>
          </div>
          <button type="button" aria-label="Close editor" @click="controller.closeAttributeEditor">
            ×
          </button>
        </div>
        <label class="attribute-editor-field"
          >Metric name<input
            v-model="controller.attributeKeyInput"
            :disabled="controller.attributeDialogMode === 'edit'"
            maxlength="120"
            autocomplete="off"
        /></label>
        <label class="attribute-editor-field"
          >Value <span>JSON or plain text</span
          ><textarea
            v-model="controller.attributeValueInput"
            rows="5"
            placeholder='e.g. 27 or {"mode":"adaptive"}'
          />
        </label>
        <p v-if="controller.attributeError" class="modal-error" role="alert">
          {{ controller.attributeError }}
        </p>
        <div class="attribute-editor-actions">
          <button
            type="button"
            class="cancel-button"
            :disabled="controller.isSavingAttribute"
            @click="controller.closeAttributeEditor"
          >
            Cancel
          </button>
          <button type="submit" class="save-button" :disabled="controller.isSavingAttribute">
            {{ controller.isSavingAttribute ? 'Saving…' : 'Save attribute' }}
          </button>
        </div>
      </form>
    </div>

    <BaseModal
      v-if="pendingDeleteAttribute"
      title="Delete attribute"
      labelled-by="delete-attribute-title"
      panel-class="attribute-delete-modal"
      backdrop-class="attribute-delete-backdrop"
      :panel-style="{ borderRadius: '12px', overflow: 'hidden' }"
      @close="closeAttributeDeleteConfirmation"
    >
      <div class="attribute-delete-content">
        <span class="attribute-delete-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path
              d="M12 8v5m0 3h.01M10.3 3.9 2.8 17.1A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z"
            />
          </svg>
        </span>
        <div class="attribute-delete-copy">
          <h2 id="delete-attribute-title">Delete this attribute?</h2>
          <p>
            You’re about to delete <strong>{{ pendingDeleteAttribute.key }}</strong
            >. This action cannot be undone.
          </p>
        </div>
      </div>
      <p v-if="attributeDeleteError" class="attribute-delete-error" role="alert">
        {{ attributeDeleteError }}
      </p>
      <footer class="attribute-delete-actions">
        <button
          class="attribute-delete-cancel"
          type="button"
          :disabled="controller.isDeletingAttribute"
          @click="closeAttributeDeleteConfirmation"
        >
          Cancel
        </button>
        <button
          class="attribute-delete-confirm"
          type="button"
          :disabled="controller.isDeletingAttribute"
          @click="confirmAttributeDelete"
        >
          {{ controller.isDeletingAttribute ? 'Deleting…' : 'Delete attribute' }}
        </button>
      </footer>
    </BaseModal>
  </section>
</template>

<style scoped>
:deep(.attribute-delete-backdrop) {
  z-index: 30;
}
:deep(.attribute-delete-modal) {
  width: min(100%, 560px);
  overflow: hidden;
  border-radius: 12px;
}
.attribute-delete-content {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 28px 28px 0;
}
.attribute-delete-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
  background: #fff1f0;
  color: #c9372c;
}
.attribute-delete-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.attribute-delete-copy h2 {
  margin: 1px 0 8px;
  color: #202233;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.25px;
}
.attribute-delete-copy p {
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.attribute-delete-copy strong {
  color: #34364a;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.attribute-delete-error {
  margin: 18px 28px 0;
  padding: 10px 12px;
  border-radius: 7px;
  background: #fff4f2;
  color: #b42318;
  font-size: 13px;
  line-height: 1.5;
}
.attribute-delete-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
  padding: 18px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.attribute-delete-cancel,
.attribute-delete-confirm {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  border: 1px solid #dde0e7;
  border-radius: 8px;
  background: #fff;
  color: #34364a;
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
}
.attribute-delete-cancel:hover:not(:disabled) {
  border-color: #c7cad4;
  background: #f8f8fb;
}
.attribute-delete-confirm {
  border-color: #c9372c;
  background: #c9372c;
  color: #fff;
}
.attribute-delete-confirm:hover:not(:disabled) {
  border-color: #ad2c23;
  background: #ad2c23;
}
.attribute-delete-cancel:focus-visible,
.attribute-delete-confirm:focus-visible {
  outline: 3px solid rgb(79 70 199 / 25%);
  outline-offset: 2px;
}
.attribute-delete-cancel:disabled,
.attribute-delete-confirm:disabled {
  cursor: wait;
  opacity: 0.65;
}
</style>
