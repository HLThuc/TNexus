<script setup lang="ts">
import { ref } from 'vue'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'

const showEditNotice = ref(false)
</script>

<template>
  <WorkspaceLayout>
    <section class="dashboard-page" aria-labelledby="dashboard-overview-title">
      <header class="dashboard-overview">
        <div>
          <h2 id="dashboard-overview-title">System Overview</h2>
          <p>Monitor live device metrics, telemetry, and system actions.</p>
        </div>
        <div class="dashboard-edit-wrap">
          <button
            class="dashboard-edit-button"
            type="button"
            @click="showEditNotice = !showEditNotice"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M11.5 4.5H5.25A1.25 1.25 0 0 0 4 5.75v9A1.25 1.25 0 0 0 5.25 16h9a1.25 1.25 0 0 0 1.25-1.25V8.5"
              />
              <path d="m9 11 1.25-.25 5.8-5.8a1.06 1.06 0 0 0-1.5-1.5l-5.8 5.8L8.5 10.5 9 11Z" />
            </svg>
            <span>Edit</span>
          </button>
          <p v-if="showEditNotice" class="dashboard-edit-notice" role="status">
            Dashboard editing is coming soon.
          </p>
        </div>
      </header>

      <div class="dashboard-canvas">
        <div class="dashboard-empty-state">
          <span class="dashboard-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4" width="6" height="6" rx="1.5" />
              <rect x="14" y="4" width="6" height="6" rx="1.5" />
              <rect x="4" y="14" width="6" height="6" rx="1.5" />
              <rect x="14" y="14" width="6" height="6" rx="1.5" />
            </svg>
          </span>
          <h3>Custom Widgets Grid Area</h3>
          <p>
            Use the Edit button on the top right to customize grid layouts, add telemetries, or
            import/export dashboard configurations.
          </p>
        </div>
      </div>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.dashboard-page {
  display: flex;
  min-height: calc(100vh - 88px);
  flex-direction: column;
}

.dashboard-overview {
  position: relative;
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

.dashboard-edit-wrap {
  position: relative;
  flex-shrink: 0;
}

.dashboard-edit-button {
  display: inline-flex;
  min-width: 74px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}

.dashboard-edit-button:hover {
  border-color: #c7c9ed;
  color: #4f46c7;
}

.dashboard-edit-button svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.dashboard-edit-notice {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 1;
  width: max-content;
  max-width: min(280px, 70vw);
  padding: 9px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
  color: #475569;
  font-size: 12px !important;
  box-shadow: 0 8px 20px rgb(15 23 42 / 9%);
}

.dashboard-canvas {
  display: grid;
  min-height: 420px;
  flex: 1;
  place-items: center;
  padding: 32px 20px;
  background: #fff;
}

.dashboard-empty-state {
  display: flex;
  width: min(100%, 390px);
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.dashboard-empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 9px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}

.dashboard-empty-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.dashboard-empty-state h3 {
  max-width: 190px;
  margin: 0 0 7px;
  color: #253047;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}

.dashboard-empty-state > p {
  max-width: 390px;
  margin: 0;
  color: #71809c;
  font-size: 12px;
  line-height: 1.4;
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
}

@media (max-width: 440px) {
  .dashboard-overview {
    gap: 10px;
    padding-right: 12px;
    padding-left: 14px;
  }

  .dashboard-overview h2 {
    font-size: 18px;
  }

  .dashboard-overview > div:first-child > p {
    max-width: 220px;
    line-height: 1.45;
  }

  .dashboard-edit-button {
    min-width: 66px;
  }
}
</style>
