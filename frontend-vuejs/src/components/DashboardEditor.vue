<script setup lang="ts">
import CustomCodeEditor from '@/components/dashboard-editor/CustomCodeEditor.vue'
import WidgetLibrary from '@/components/dashboard-editor/WidgetLibrary.vue'
import { useDashboardEditor } from '@/composables/useDashboardEditor'

const {
  widgets,
  editingMode,
  customHtml,
  isPreviewing,
  saveNotice,
  isCancelDialogOpen,
  isEditing,
  activeViewMode,
  sandboxedHtml,
  widgetLibrary,
  addWidget,
  removeWidget,
  startDragging,
  dropWidget,
  saveDashboard,
  showDashboardPreview,
  editDashboard,
  cancelDashboardEdit,
  toggleEditingMode,
} = useDashboardEditor()
</script>

<template>
  <WidgetLibrary
    v-if="isEditing"
    :widgets="widgetLibrary"
    :mode="editingMode!"
    @add="addWidget"
    @drag-start="startDragging"
  />

  <section class="dashboard-page" aria-labelledby="dashboard-overview-title">
    <header class="dashboard-overview">
      <div class="overview-copy">
        <h2 id="dashboard-overview-title">System Overview</h2>
        <p>Monitor live device metrics, telemetry, and system actions.</p>
      </div>
      <div v-if="isEditing" class="dashboard-actions">
        <button class="button button--primary" type="button" @click="saveDashboard">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 3.5h10l2 2v11H4z" />
            <path d="M7 3.5v5h6v-5M7 16v-4h6v4" />
          </svg>
          Save
        </button>
        <button class="button" type="button" @click="toggleEditingMode">
          {{ editingMode === 'custom' ? 'Preset' : 'Custom' }}
        </button>
        <button class="button button--muted" type="button" @click="showDashboardPreview">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z" />
            <circle cx="10" cy="10" r="2" />
          </svg>
          Preview
        </button>
        <button class="button button--cancel" type="button" @click="isCancelDialogOpen = true">
          Cancel
        </button>
      </div>
      <div v-else class="dashboard-actions">
        <span v-if="saveNotice" class="save-notice" role="status">{{ saveNotice }}</span>
        <button v-if="isPreviewing" class="button" type="button" @click="editDashboard">
          Edit
        </button>
        <button v-else class="button" type="button" @click="editDashboard">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M11.5 4.5H5.25A1.25 1.25 0 0 0 4 5.75v9A1.25 1.25 0 0 0 5.25 16h9a1.25 1.25 0 0 0 1.25-1.25V8.5"
            />
            <path d="m9 11 1.25-.25 5.8-5.8a1.06 1.06 0 0 0-1.5-1.5l-5.8 5.8L8.5 10.5 9 11Z" />
          </svg>
          Edit
        </button>
      </div>
    </header>

    <div
      class="dashboard-canvas"
      :class="{
        'dashboard-canvas--editing': isEditing,
        'dashboard-canvas--empty':
          widgets.length === 0 && editingMode !== 'custom' && activeViewMode !== 'custom',
        'dashboard-canvas--custom-editor': editingMode === 'custom',
      }"
      @dragover.prevent
      @drop.prevent="isEditing && dropWidget($event)"
    >
      <CustomCodeEditor v-if="editingMode === 'custom'" v-model="customHtml" />

      <iframe
        v-else-if="!isEditing && activeViewMode === 'custom'"
        class="custom-dashboard-preview"
        :srcdoc="sandboxedHtml"
        sandbox="allow-scripts"
        title="Custom dashboard preview"
      ></iframe>

      <div
        v-else-if="widgets.length === 0"
        class="empty-state"
        :class="{ 'empty-state--editing': isEditing }"
      >
        <span class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="4" width="6" height="6" rx="1.5" />
            <rect x="14" y="4" width="6" height="6" rx="1.5" />
            <rect x="4" y="14" width="6" height="6" rx="1.5" />
            <rect x="14" y="14" width="6" height="6" rx="1.5" />
          </svg>
        </span>
        <h3>
          {{ isEditing ? 'Drop widgets to build your dashboard' : 'Custom Widgets Grid Area' }}
        </h3>
        <p>
          {{
            isEditing
              ? 'Choose a widget from the library or drag it here. You can rearrange your dashboard later.'
              : 'Use the Edit button on the top right to customize grid layouts, add telemetries, or import/export dashboard configurations.'
          }}
        </p>
      </div>

      <div v-else class="dashboard-widget-grid">
        <article v-for="(widget, index) in widgets" :key="widget.id" class="dashboard-widget">
          <header class="widget-heading">
            <div>
              <span class="widget-number">WIDGET {{ String(index + 1).padStart(2, '0') }}</span>
              <h3>{{ widgetLibrary.find((item) => item.type === widget.type)?.label }}</h3>
            </div>
            <button
              v-if="isEditing"
              class="remove-widget"
              type="button"
              :aria-label="`Remove ${widgetLibrary.find((item) => item.type === widget.type)?.label}`"
              @click="removeWidget(widget.id)"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
            </button>
          </header>
          <div class="widget-body">
            <button
              v-if="widget.type === 'action'"
              class="widget-action"
              type="button"
              @click="widget.enabled = !widget.enabled"
            >
              {{ widget.enabled ? 'Action sent' : 'Run action' }}
            </button>
            <button
              v-else-if="widget.type === 'switch'"
              class="widget-switch"
              :class="{ 'widget-switch--on': widget.enabled }"
              type="button"
              :aria-pressed="widget.enabled"
              @click="widget.enabled = !widget.enabled"
            >
              <span></span>{{ widget.enabled ? 'On' : 'Off' }}
            </button>
            <div v-else-if="widget.type === 'signal'" class="widget-signal">
              <span :class="{ 'widget-signal--on': widget.enabled }"></span
              >{{ widget.enabled ? 'Active' : 'Inactive' }}
            </div>
            <button
              v-else-if="widget.type === 'text-switch'"
              class="widget-text-switch"
              type="button"
              @click="widget.enabled = !widget.enabled"
            >
              <span :class="{ 'is-selected': widget.enabled }">ON</span
              ><span :class="{ 'is-selected': !widget.enabled }">OFF</span>
            </button>
            <div v-else-if="widget.type === 'value'" class="widget-reading">
              <span>Temperature</span><strong>22.4 <small>°C</small></strong
              ><span class="reading-caption">Latest device value</span>
            </div>
            <form v-else class="widget-send" @submit.prevent="widget.enabled = true">
              <label :for="`widget-value-${widget.id}`">Value to send</label>
              <div>
                <input
                  :id="`widget-value-${widget.id}`"
                  v-model="widget.value"
                  placeholder="Enter a value"
                /><button type="submit">{{ widget.enabled ? 'Sent' : 'Send' }}</button>
              </div>
            </form>
          </div>
        </article>
      </div>
    </div>

    <div v-if="isCancelDialogOpen" class="dialog-backdrop" @click.self="isCancelDialogOpen = false">
      <section
        class="cancel-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-dialog-title"
        aria-describedby="cancel-dialog-description"
      >
        <span class="dialog-icon" aria-hidden="true">!</span>
        <h2 id="cancel-dialog-title">Discard dashboard changes?</h2>
        <p id="cancel-dialog-description">
          Your unsaved {{ editingMode === 'custom' ? 'custom HTML' : 'preset layout' }} changes will
          be lost.
        </p>
        <div class="dialog-actions">
          <button class="button" type="button" @click="isCancelDialogOpen = false">
            Keep editing
          </button>
          <button class="button button--discard" type="button" @click="cancelDashboardEdit">
            Discard changes
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  min-height: calc(100vh - 88px);
  flex-direction: column;
}
.dashboard-overview {
  display: flex;
  min-height: 100px;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px 18px 22px;
  background: #f7f8ff;
}
.dashboard-overview h2 {
  margin: 0 0 3px;
  color: #171d31;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
}
.dashboard-overview p {
  margin: 0;
  color: #71809c;
  font-size: 12px;
}
.dashboard-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 10px;
}
.button {
  display: inline-flex;
  min-width: 88px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}
.button:hover:not(:disabled) {
  border-color: #c7c9ed;
  color: #4f46c7;
}
.button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.button--primary {
  border-color: #4f46e5;
  background: #4f46e5;
  color: #fff;
}
.button--primary:hover:not(:disabled) {
  border-color: #4338ca;
  background: #4338ca;
  color: #fff;
}
.button--muted {
  color: #94a3b8;
}
.button--cancel {
  border-color: #f0d7d5;
  color: #b42318;
}
.button--cancel:hover:not(:disabled) {
  border-color: #e7aaa5;
  background: #fff7f6;
  color: #b42318;
}
.save-notice {
  color: #13865e;
  font-size: 11px;
}
.dashboard-canvas {
  position: relative;
  display: flex;
  min-height: 420px;
  flex: 1;
  padding: 30px 22px;
  background: #fff;
}
.dashboard-canvas--editing {
  outline: 2px dashed transparent;
  outline-offset: -10px;
  transition: outline-color 0.15s ease;
}
.dashboard-canvas--editing:focus-within,
.dashboard-canvas--editing:hover {
  outline-color: #e4e3fa;
}
.dashboard-canvas--empty {
  align-items: center;
  justify-content: center;
}
.dashboard-canvas--custom-editor {
  min-height: 420px;
  overflow: hidden;
  padding: 0;
}
.custom-dashboard-preview {
  display: block;
  width: 100%;
  min-height: 420px;
  flex: 1;
  border: 0;
  background: #fff;
}
.empty-state {
  display: flex;
  width: min(100%, 390px);
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 9px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
.empty-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.empty-state h3 {
  max-width: 250px;
  margin: 0 0 7px;
  color: #253047;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}
.empty-state p {
  max-width: 390px;
  margin: 0;
  color: #71809c;
  font-size: 12px;
  line-height: 1.5;
}
.empty-state--editing .empty-icon {
  border-style: dashed;
  background: #fbfbff;
}
.dashboard-widget-grid {
  display: grid;
  width: 100%;
  align-content: start;
  grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
  gap: 18px;
}
.dashboard-widget {
  min-width: 0;
  overflow: hidden;
  border: 1px solid #e7e9f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 4%);
}
.widget-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 15px 16px 12px;
  border-bottom: 1px solid #f0f1f5;
}
.widget-number {
  color: #9299a8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.65px;
}
.widget-heading h3 {
  margin: 4px 0 0;
  color: #273248;
  font-size: 14px;
}
.remove-widget {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #98a1b1;
  cursor: pointer;
}
.remove-widget:hover {
  background: #fff1f0;
  color: #c2413b;
}
.remove-widget svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
}
.widget-body {
  display: grid;
  min-height: 108px;
  place-items: center;
  padding: 17px;
}
.widget-action {
  min-width: 128px;
  padding: 10px 16px;
  border: 0;
  border-radius: 8px;
  background: #059669;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}
.widget-action:hover {
  background: #047857;
}
.widget-switch {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 12px;
}
.widget-switch span {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 15px;
  background: #cbd5e1;
  transition: background 0.15s;
}
.widget-switch span::after {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
  content: '';
  transition: transform 0.15s;
}
.widget-switch--on span {
  background: #10b981;
}
.widget-switch--on span::after {
  transform: translateX(18px);
}
.widget-signal {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #64748b;
  font-size: 12px;
}
.widget-signal > span {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #cbd5e1;
}
.widget-signal > .widget-signal--on {
  background: #10b981;
  box-shadow: 0 0 0 4px #d1fae5;
}
.widget-text-switch {
  display: flex;
  overflow: hidden;
  padding: 0;
  border: 1px solid #d5dbe5;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
}
.widget-text-switch span {
  padding: 8px 12px;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
}
.widget-text-switch span.is-selected {
  background: #10b981;
  color: #fff;
}
.widget-reading {
  display: grid;
  justify-items: center;
  color: #71809c;
  font-size: 11px;
}
.widget-reading strong {
  margin: 5px 0;
  color: #1e293b;
  font-size: 26px;
}
.widget-reading small {
  font-size: 14px;
  font-weight: 500;
}
.reading-caption {
  color: #a0a8b7;
  font-size: 10px;
}
.widget-send {
  width: 100%;
  max-width: 250px;
}
.widget-send label {
  display: block;
  margin-bottom: 6px;
  color: #64748b;
  font-size: 11px;
}
.widget-send > div {
  display: flex;
  gap: 7px;
}
.widget-send input {
  min-width: 0;
  flex: 1;
  padding: 8px 10px;
  border: 1px solid #dbe1ea;
  border-radius: 6px;
  font-size: 11px;
}
.widget-send button {
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: #4f46e5;
  color: white;
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
}
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(15 23 42 / 42%);
  backdrop-filter: blur(2px);
}
.cancel-dialog {
  width: min(100%, 410px);
  padding: 26px;
  border: 1px solid #e8eaf0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(15 23 42 / 22%);
}
.dialog-icon {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 11px;
  background: #fff1f0;
  color: #c2413b;
  font-size: 19px;
  font-weight: 700;
}
.cancel-dialog h2 {
  margin: 18px 0 8px;
  color: #202a3b;
  font-size: 18px;
  letter-spacing: -0.25px;
}
.cancel-dialog p {
  margin: 0;
  color: #707b8e;
  font-size: 13px;
  line-height: 1.55;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 24px;
}
.dialog-actions .button {
  min-width: 0;
}
.button--discard {
  border-color: #c2413b;
  background: #c2413b;
  color: #fff;
}
.button--discard:hover:not(:disabled) {
  border-color: #a8322d;
  background: #a8322d;
  color: #fff;
}
@media (max-width: 760px) {
  .dashboard-page {
    min-height: calc(100vh - 72px);
  }
  .dashboard-overview {
    min-height: 94px;
    padding-right: 16px;
    padding-left: 18px;
  }
  .dashboard-overview h2 {
    font-size: 20px;
  }
  .dashboard-actions {
    gap: 6px;
  }
  .button {
    min-width: auto;
    padding: 0 9px;
  }
  .save-notice {
    display: none;
  }
}
@media (max-width: 520px) {
  .dashboard-overview {
    align-items: flex-start;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    padding: 16px;
  }
  .dashboard-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .dashboard-canvas {
    padding: 22px 16px;
  }
  .dashboard-canvas--custom-editor {
    padding: 0;
  }
  .dashboard-widget-grid {
    grid-template-columns: 1fr;
  }
}
</style>
