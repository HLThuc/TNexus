<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BaseModal from '@/components/base/BaseModal.vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import RuleActionForm from '@/components/rules/RuleActionForm.vue'
import RuleConditionForm from '@/components/rules/RuleConditionForm.vue'
import CreateDeviceOwnerSelect from '@/components/CreateDeviceOwnerSelect.vue'
import { apiRequest } from '@/services/api'
import {
  createRule as createRuleRequest,
  deleteRule as deleteRuleRequest,
  getRule,
  updateRule,
} from '@/services/rules'
import { getAllUsers, getCurrentUser, getUserById } from '@/services/users'
import type { Rule, RuleAction, RuleCondition, RulePayload } from '@/types/rule'
import type { UserProfile } from '@/types/user'

const route = useRoute()
const router = useRouter()
const isCreateMode = computed(() => route.name === 'rule-create')
const ruleId = computed(() => String(route.params.id || ''))
const original = ref<Rule | null>(null)
const draft = ref<Rule | null>(null)
const isEditing = ref(false)
const isLoading = ref(true)
const isSaving = ref(false)
const isDeleting = ref(false)
const isDeleteConfirmationOpen = ref(false)
const deleteError = ref('')
const errorMessage = ref('')
const notice = ref('')
const deviceOptions = ref<Array<{ id: string; name: string }>>([])
const users = ref<UserProfile[]>([])
const currentUser = ref<UserProfile | null>(null)
const ownerProfile = ref<UserProfile | null>(null)
const selectedOwnerId = ref('')
const isLoadingOwners = ref(false)
const ownerError = ref('')
const usersLoaded = ref(false)
const weekDays = [
  { value: 'MONDAY', label: 'Mon' },
  { value: 'TUESDAY', label: 'Tue' },
  { value: 'WEDNESDAY', label: 'Wed' },
  { value: 'THURSDAY', label: 'Thu' },
  { value: 'FRIDAY', label: 'Fri' },
  { value: 'SATURDAY', label: 'Sat' },
  { value: 'SUNDAY', label: 'Sun' },
]
const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

function cloneRule(rule: Rule): Rule {
  return JSON.parse(JSON.stringify(rule)) as Rule
}

function toLocalDateTimeInput(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function toApiDateTime(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

function prepareRuleForEditing(rule: Rule): Rule {
  const editable = cloneRule(rule)
  editable.condition.startTime = toLocalDateTimeInput(editable.condition.startTime)
  if (editable.condition.type.startsWith('SCHEDULE')) {
    editable.condition.timeZone = browserTimeZone
  }
  return editable
}

function createEmptyRule(): Rule {
  return {
    id: '',
    name: '',
    isActive: true,
    condition: {
      type: 'THRESHOLD',
      deviceId: '',
      scope: 'TELEMETRY',
      metricName: '',
      operator: '>',
      value: '',
    },
    minInterval: 60,
    ruleActions: [
      {
        actionType: 'NOTIFICATION',
        actionConfig: { channel: 'EMAIL', target: '', content: '' },
        subCondition: null,
        executionOrder: 0,
      },
    ],
  }
}

async function loadDeviceOptions(): Promise<void> {
  try {
    const response = await apiRequest<Array<{ id: string; name: string }>>(
      '/devices?limit=100&page=1',
    )
    deviceOptions.value = Array.isArray(response.data) ? response.data : []
  } catch {
    // The rule remains editable when device suggestions are unavailable.
  }
}

async function loadOwnerUsers(): Promise<void> {
  if (usersLoaded.value || isLoadingOwners.value) return
  isLoadingOwners.value = true
  ownerError.value = ''
  try {
    const allUsers = await getAllUsers()
    for (const profile of [ownerProfile.value, currentUser.value]) {
      if (profile && !allUsers.some((user) => user.id === profile.id)) {
        allUsers.unshift(profile)
      }
    }
    users.value = allUsers
    usersLoaded.value = true
  } catch (error) {
    ownerError.value = error instanceof Error ? error.message : 'Unable to load owners.'
  } finally {
    isLoadingOwners.value = false
  }
}

async function loadRule(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const rule = await getRule(ruleId.value)
    original.value = cloneRule(rule)
    draft.value = prepareRuleForEditing(rule)
    selectedOwnerId.value = rule.userId || rule.user?.id || ''
    ownerProfile.value = rule.user || null
    if (ownerProfile.value && !users.value.some((user) => user.id === ownerProfile.value?.id)) {
      users.value.unshift(ownerProfile.value)
    }
    if (!ownerProfile.value && selectedOwnerId.value) {
      try {
        ownerProfile.value = await getUserById(selectedOwnerId.value)
        if (!users.value.some((user) => user.id === ownerProfile.value?.id)) {
          users.value.unshift(ownerProfile.value)
        }
      } catch {
        // Keep the owner ID visible if the profile endpoint is unavailable.
      }
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load this rule.'
  } finally {
    isLoading.value = false
  }
}

function beginEditing(): void {
  if (!original.value) return
  draft.value = prepareRuleForEditing(original.value)
  selectedOwnerId.value = original.value.userId || original.value.user?.id || ''
  isEditing.value = true
  errorMessage.value = ''
}

function cancelEditing(): void {
  if (original.value) {
    draft.value = cloneRule(original.value)
    selectedOwnerId.value = original.value.userId || original.value.user?.id || ''
    ownerProfile.value = original.value.user || ownerProfile.value
  }
  isEditing.value = false
  errorMessage.value = ''
}

function createAction(): RuleAction {
  return {
    actionType: 'NOTIFICATION',
    actionConfig: { channel: 'EMAIL', target: '', content: '' },
    subCondition: null,
    executionOrder: draft.value?.ruleActions.length || 0,
  }
}

function makeConditionPayload(condition: RuleCondition): RuleCondition {
  if (condition.type === 'THRESHOLD') {
    return {
      type: 'THRESHOLD',
      deviceId: condition.deviceId,
      scope: condition.scope,
      metricName: condition.metricName,
      operator: condition.operator,
      value: condition.value,
    }
  }
  if (condition.type === 'ONCE') {
    return { type: 'ONCE', startTime: toApiDateTime(condition.startTime) }
  }
  if (condition.type === 'SCHEDULE_DAILY') {
    return {
      type: 'SCHEDULE_DAILY',
      startTime: toApiDateTime(condition.startTime),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  if (condition.type === 'SCHEDULE_WEEKLY') {
    return {
      type: 'SCHEDULE_WEEKLY',
      startTime: toApiDateTime(condition.startTime),
      days: weekDays
        .map((day) => day.value)
        .filter((day) => (condition.days || []).map(String).includes(day)),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  if (condition.type === 'SCHEDULE_MONTHLY') {
    return {
      type: 'SCHEDULE_MONTHLY',
      startTime: toApiDateTime(condition.startTime),
      days: [...new Set((condition.days || []).map(Number))]
        .filter((day) => Number.isInteger(day) && day >= 1 && day <= 31)
        .sort((a, b) => a - b),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  return { ...condition }
}

function getBrowserTimezoneOffset(): number {
  return -new Date().getTimezoneOffset()
}

function makePayload(rule: Rule): RulePayload {
  return {
    userId: selectedOwnerId.value || undefined,
    name: rule.name.trim(),
    isActive: rule.isActive,
    condition: makeConditionPayload(rule.condition),
    minInterval: Math.max(60, Number(rule.minInterval) || 60),
    ruleActions: rule.ruleActions.map((action, index) => ({
      actionType: action.actionType,
      actionConfig: action.actionConfig,
      subCondition:
        action.subCondition?.type === 'TIME_RANGE'
          ? { ...action.subCondition, tzOffset: getBrowserTimezoneOffset() }
          : action.subCondition,
      executionOrder: index,
    })),
  }
}

async function saveRule(): Promise<void> {
  if (!draft.value) return
  if (!draft.value.name.trim()) {
    errorMessage.value = 'Enter a name for this rule.'
    return
  }
  if (
    ['ONCE', 'SCHEDULE_DAILY', 'SCHEDULE_WEEKLY', 'SCHEDULE_MONTHLY'].includes(
      draft.value.condition.type,
    ) &&
    !draft.value.condition.startTime
  ) {
    errorMessage.value = 'Choose a start date and time for this condition.'
    return
  }
  if (
    ['SCHEDULE_WEEKLY', 'SCHEDULE_MONTHLY'].includes(draft.value.condition.type) &&
    !draft.value.condition.days?.length
  ) {
    errorMessage.value =
      draft.value.condition.type === 'SCHEDULE_WEEKLY'
        ? 'Select at least one day of the week.'
        : 'Select at least one day of the month.'
    return
  }
  if (draft.value.ruleActions.length === 0) {
    errorMessage.value = 'Add at least one action step.'
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    const saved = isCreateMode.value
      ? await createRuleRequest(makePayload(draft.value))
      : await updateRule(ruleId.value, makePayload(draft.value))
    let savedOwnerId = saved?.userId || selectedOwnerId.value || saved?.user?.id || ''
    if (!savedOwnerId && isCreateMode.value) {
      try {
        const profile = currentUser.value || (await getCurrentUser())
        if (profile) {
          currentUser.value = profile
          savedOwnerId = profile.id
        }
      } catch {
        // The rule was saved; owner details can still be resolved when the page loads again.
      }
    }
    let selectedOwner =
      users.value.find((user) => user.id === savedOwnerId) ||
      (currentUser.value?.id === savedOwnerId ? currentUser.value : null) ||
      saved?.user ||
      null
    if (savedOwnerId && (!selectedOwner?.name || !selectedOwner?.email)) {
      try {
        selectedOwner = await getUserById(savedOwnerId)
      } catch {
        // Keep any available owner details if the profile endpoint is unavailable.
      }
    }
    if (selectedOwner && !users.value.some((user) => user.id === selectedOwner?.id)) {
      users.value.unshift(selectedOwner)
    }
    const normalized = {
      ...draft.value,
      ...(saved || {}),
      userId: savedOwnerId || draft.value.userId,
      user: selectedOwner || saved?.user || draft.value.user || ownerProfile.value,
    }
    original.value = cloneRule(normalized)
    draft.value = cloneRule(normalized)
    ownerProfile.value = normalized.user || null
    selectedOwnerId.value = normalized.userId || normalized.user?.id || ''
    isEditing.value = false
    notice.value = isCreateMode.value ? 'Rule created successfully.' : 'Rule saved successfully.'
    window.setTimeout(() => (notice.value = ''), 3000)
    if (isCreateMode.value && saved?.id) {
      await router.replace({ name: 'rule-detail', params: { id: saved.id } })
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save this rule.'
  } finally {
    isSaving.value = false
  }
}

function openDeleteConfirmation(): void {
  if (isDeleting.value || isCreateMode.value) return
  deleteError.value = ''
  isDeleteConfirmationOpen.value = true
}

function closeDeleteConfirmation(): void {
  if (isDeleting.value) return
  isDeleteConfirmationOpen.value = false
  deleteError.value = ''
}

async function deleteCurrentRule(): Promise<void> {
  if (!original.value || isCreateMode.value || isDeleting.value) return
  isDeleting.value = true
  deleteError.value = ''
  try {
    await deleteRuleRequest(ruleId.value)
    isDeleteConfirmationOpen.value = false
    await router.push({ name: 'rules' })
  } catch (error) {
    deleteError.value = error instanceof Error ? error.message : 'Unable to delete this rule.'
  } finally {
    isDeleting.value = false
  }
}

onMounted(() => {
  void loadDeviceOptions()
  void getCurrentUser()
    .then((profile) => {
      currentUser.value = profile
      if (profile && !users.value.some((user) => user.id === profile.id)) {
        users.value.unshift(profile)
      }
      if (isCreateMode.value && profile && !selectedOwnerId.value) {
        selectedOwnerId.value = profile.id
        ownerProfile.value = profile
      }
    })
    .catch(() => {
      // The rule remains usable if current-user details are unavailable.
    })
  if (isCreateMode.value) {
    draft.value = createEmptyRule()
    isEditing.value = true
    isLoading.value = false
  } else {
    void loadRule()
  }
})
</script>

<template>
  <WorkspaceLayout>
    <section class="detail-page" aria-labelledby="rule-title">
      <div class="detail-topline">
        <RouterLink class="back-link" :to="{ name: 'rules' }"
          ><span aria-hidden="true">←</span> Back to Rules</RouterLink
        >
        <div class="top-actions">
          <template v-if="isEditing">
            <button class="save-button" type="button" :disabled="isSaving" @click="saveRule">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 3.5h10l2 2V16H4zM7 3.5v5h6v-5M7 16v-4h6v4" />
              </svg>
              {{ isSaving ? 'Saving…' : isCreateMode ? 'Create rule' : 'Save' }}
            </button>
            <button
              v-if="!isCreateMode"
              class="delete-button"
              type="button"
              @click="openDeleteConfirmation"
            >
              Delete
            </button>
            <button class="cancel-button" type="button" @click="cancelEditing">Cancel</button>
          </template>
          <button v-else-if="original" class="edit-button" type="button" @click="beginEditing">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z" />
            </svg>
            Edit
          </button>
        </div>
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>
      <div v-if="isLoading" class="loading-state"><span class="spinner"></span>Loading rule…</div>
      <div v-else-if="draft" class="detail-body">
        <header class="detail-heading">
          <div class="title-line">
            <input
              v-if="isEditing"
              v-model="draft.name"
              class="name-input"
              aria-label="Rule name"
            />
            <h2 v-else id="rule-title">{{ draft.name }}</h2>
            <label class="status-pill" :class="draft.isActive ? 'is-enabled' : 'is-disabled'">
              <input
                v-if="isEditing"
                v-model="draft.isActive"
                type="checkbox"
                aria-label="Rule enabled"
              />
              <i v-else aria-hidden="true"></i>{{ draft.isActive ? 'Enabled' : 'Disabled' }}
            </label>
            <div class="rule-owner-area">
              <span class="rule-owner-label">Owner:</span>
              <CreateDeviceOwnerSelect
                v-if="isEditing"
                v-model="selectedOwnerId"
                :users="users"
                :is-loading="isLoadingOwners"
                :error="ownerError"
                :show-label="false"
                :show-admin-badge="false"
                menu-placement="below"
                :current-user-id="currentUser?.id"
                :wide-menu="true"
                hint=""
                id-prefix="rule-edit-owner"
                @request-users="loadOwnerUsers"
              />
              <div v-else-if="ownerProfile" class="rule-owner-profile">
                <span class="rule-owner-avatar" aria-hidden="true">
                  {{ (ownerProfile.name || ownerProfile.email || 'U').slice(0, 1).toUpperCase() }}
                </span>
                <span class="rule-owner-copy">
                  <strong>{{ ownerProfile.name || `User ${ownerProfile.id}` }}</strong>
                  <small>{{ ownerProfile.email || '—' }}</small>
                </span>
              </div>
              <span v-else class="rule-owner-loading" role="status">
                {{ selectedOwnerId ? `User ${selectedOwnerId}` : 'Loading owner…' }}
              </span>
            </div>
          </div>
          <div class="detail-heading-meta">
            <p>
              {{
                isEditing
                  ? 'Editable form · Review and modify the trigger and ordered action configuration.'
                  : 'Rule configuration · Review the trigger and ordered action configuration.'
              }}
            </p>
          </div>
        </header>

        <RuleConditionForm
          v-model="draft.condition"
          v-model:min-interval="draft.minInterval"
          :editing="isEditing"
          :device-options="deviceOptions"
        />

        <div class="actions-heading">
          <h3>Actions</h3>
          <span>Executed in the order shown</span>
        </div>
        <RuleActionForm
          v-for="(action, index) in draft.ruleActions"
          :key="action.id || index"
          :model-value="action"
          :index="index"
          :editing="isEditing"
          :can-remove="draft.ruleActions.length > 1"
          :device-options="deviceOptions"
          @update:model-value="draft.ruleActions[index] = $event"
          @remove="draft.ruleActions.splice(index, 1)"
        />
        <button
          v-if="isEditing"
          class="add-step-button"
          type="button"
          @click="draft.ruleActions.push(createAction())"
        >
          ＋ Add another action step
        </button>
      </div>
      <BaseModal
        v-if="isDeleteConfirmationOpen"
        title="Delete rule"
        labelled-by="delete-rule-title"
        panel-class="rule-delete-modal"
        :panel-style="{ borderRadius: '12px', overflow: 'hidden' }"
        @close="closeDeleteConfirmation"
      >
        <div class="rule-delete-content">
          <span class="rule-delete-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M12 8v5m0 3h.01M10.3 3.9 2.8 17.1A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z"
              />
            </svg>
          </span>
          <div class="rule-delete-copy">
            <h2 id="delete-rule-title">Delete this rule?</h2>
            <p>
              You’re about to delete <strong>{{ original?.name || draft?.name }}</strong
              >. This action cannot be undone.
            </p>
          </div>
        </div>
        <p v-if="deleteError" class="rule-delete-error" role="alert">{{ deleteError }}</p>
        <footer class="rule-delete-actions">
          <button
            class="rule-delete-cancel"
            type="button"
            :disabled="isDeleting"
            @click="closeDeleteConfirmation"
          >
            Cancel
          </button>
          <button
            class="rule-delete-confirm"
            type="button"
            :disabled="isDeleting"
            @click="deleteCurrentRule"
          >
            {{ isDeleting ? 'Deleting…' : 'Delete rule' }}
          </button>
        </footer>
      </BaseModal>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.detail-page {
  min-height: 100%;
  color: #202233;
}
.detail-topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -8px 0 27px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: #5147d9;
  font-size: 13px;
  font-weight: 500;
}
.back-link span {
  font-size: 19px;
}
.top-actions {
  display: flex;
  gap: 10px;
}
.top-actions button {
  display: inline-flex;
  height: 36px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 14px;
  border-radius: 9px;
  cursor: pointer;
  font-size: 12px;
}
.top-actions svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.edit-button {
  border: 1px solid #e0e4ed;
  background: #fff;
  color: #394157;
}
.cancel-button {
  border: 1px solid #ff8989;
  background: #fff;
  color: #52607a;
}
.delete-button {
  border: 1px solid #f0d7d5;
  background: #fff;
  color: #b42318;
}
.delete-button:hover {
  border-color: #e7aaa5;
  background: #fff7f6;
}
.save-button {
  border: 1px solid #5147d9;
  background: #5147d9;
  color: #fff;
}
.save-button:disabled {
  opacity: 0.65;
  cursor: wait;
}
.detail-heading {
  margin-bottom: 27px;
}
.detail-heading-meta {
  position: relative;
  display: block;
  margin-top: 8px;
}
.detail-heading-meta > p {
  margin: 0;
  color: #71809c;
  font-size: 13px;
}
.rule-owner-area {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-left: auto;
}
.title-line :deep(.create-owner-field) {
  width: 230px;
  margin-top: 0;
}
.title-line :deep(.create-owner-select) {
  min-height: 42px;
}
.title-line :deep(.create-owner-trigger) {
  min-height: 42px;
  padding: 4px 9px;
}
.title-line :deep(.create-owner-avatar) {
  width: 32px;
  height: 32px;
}
.title-line :deep(.create-owner-menu--wide) {
  right: 0;
  left: auto;
}
.rule-owner-label {
  color: #20283a;
  font-size: 13px;
  white-space: nowrap;
}
.rule-owner-profile {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}
.rule-owner-avatar {
  display: grid;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #eeedff;
  color: #5147d9;
  font-size: 12px;
  font-weight: 700;
}
.rule-owner-copy {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.rule-owner-copy strong,
.rule-owner-copy small {
  overflow: hidden;
  max-width: 220px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rule-owner-copy strong {
  color: #20283a;
  font-size: 12px;
  font-weight: 600;
}
.rule-owner-copy small,
.rule-owner-loading {
  color: #788197;
  font-size: 10px;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 13px;
}
.title-line h2 {
  margin: 0;
  font-size: 26px;
  letter-spacing: -0.8px;
}
.detail-heading p {
  margin: 0;
  color: #71809c;
  font-size: 13px;
}
.name-input {
  width: min(460px, 65vw);
  height: 42px;
  padding: 0 11px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  color: #202233;
  font-size: 22px;
  font-weight: 700;
}
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border-radius: 18px;
  font-size: 11px;
}
.status-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.is-enabled {
  background: #edf8f2;
  color: #19805b;
}
.is-disabled {
  background: #f0f1f4;
  color: #747a8b;
}
.status-pill input {
  accent-color: #19805b;
}
.actions-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 28px 0 16px;
}
.actions-heading h3 {
  margin: 0;
  font-size: 15px;
}
.actions-heading span {
  color: #71809c;
  font-size: 12px;
}
.add-step-button {
  width: 100%;
  height: 46px;
  border: 1px dashed #d9deea;
  border-radius: 10px;
  background: #fff;
  color: #687b9b;
  cursor: pointer;
  font-size: 13px;
}
.add-step-button:hover {
  border-color: #aaa5ef;
  background: #fbfaff;
  color: #5147d9;
}
.loading-state {
  display: flex;
  min-height: 260px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #687b9b;
  font-size: 13px;
}
.spinner {
  width: 17px;
  height: 17px;
  border: 2px solid #dedcf8;
  border-top-color: #5147d9;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.error-message,
.notice {
  margin: 0 0 14px;
  padding: 11px 14px;
  border-radius: 8px;
  font-size: 12px;
}
.error-message {
  background: #fff4f3;
  color: #b42318;
}
.notice {
  background: #edf8f2;
  color: #19805b;
}
:deep(.rule-delete-modal) {
  width: min(100%, 560px);
  overflow: hidden;
  border-radius: 12px;
}
.rule-delete-content {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 28px 28px 0;
}
.rule-delete-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
  background: #fff1f0;
  color: #c9372c;
}
.rule-delete-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}
.rule-delete-copy h2 {
  margin: 1px 0 8px;
  color: #202233;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.25px;
}
.rule-delete-copy p {
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.rule-delete-copy strong {
  color: #34364a;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.rule-delete-error {
  margin: 18px 28px 0;
  padding: 10px 12px;
  border-radius: 7px;
  background: #fff4f2;
  color: #b42318;
  font-size: 13px;
  line-height: 1.5;
}
.rule-delete-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
  padding: 18px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.rule-delete-cancel,
.rule-delete-confirm {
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
.rule-delete-confirm {
  border-color: #c9372c;
  background: #c9372c;
  color: #fff;
}
.rule-delete-cancel:disabled,
.rule-delete-confirm:disabled {
  cursor: wait;
  opacity: 0.65;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 620px) {
  .detail-topline {
    margin-bottom: 22px;
  }
  .detail-heading {
    margin-bottom: 20px;
  }
  .detail-heading-meta {
    min-height: 80px;
  }
  .rule-owner-area {
    width: 100%;
    justify-content: flex-start;
    margin-left: 0;
  }
  .title-line :deep(.create-owner-field) {
    width: min(230px, calc(100vw - 120px));
  }
  .title-line {
    align-items: flex-start;
    flex-direction: column;
    gap: 9px;
  }
  .title-line h2 {
    font-size: 22px;
  }
}
</style>
