<script setup lang="ts">
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
</script>

<template>
  <WorkspaceLayout>
    <section class="placeholder-page">
      <p class="eyebrow">WORKSPACE</p>
      <h1>{{ $route.meta.title }}</h1>
      <p>This section is planned for a future release.</p>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.placeholder-page {
  padding: 8px 0;
}
.eyebrow {
  margin: 0 0 9px;
  color: #7772c8;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.2px;
}
h1 {
  margin: 0;
  color: #202233;
  font-size: clamp(25px, 3vw, 32px);
  letter-spacing: -1px;
}
.placeholder-page > p:last-child {
  margin: 9px 0 0;
  color: #858a99;
  font-size: 13px;
}
</style>
