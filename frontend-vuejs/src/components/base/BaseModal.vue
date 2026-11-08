<script setup lang="ts">
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div class="dialog-backdrop" @click.self="emit('close')">
    <section class="base-modal" role="dialog" aria-modal="true" :aria-label="title">
      <slot />
    </section>
  </div>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(24 31 48 / 38%);
}
.base-modal {
  width: min(100%, 560px);
  max-height: min(90vh, 760px);
  overflow: visible;
  border: 1px solid #e9eaf0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(16 24 40 / 22%);
}
</style>
