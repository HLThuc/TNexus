<script setup lang="ts">
const visible = defineModel<boolean>({ required: true })
</script>

<template>
  <button
    class="auth-visibility"
    type="button"
    :aria-label="visible ? 'Hide password' : 'Show password'"
    :aria-pressed="visible"
    @click="visible = !visible"
  >
    <svg v-if="visible" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
      <circle cx="12" cy="12" r="2.5" stroke="currentColor" stroke-width="1.6" />
    </svg>
    <svg v-else viewBox="882 516 18 18" fill="none" aria-hidden="true">
      <path
        d="M885 518l12 12M893 524a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm4.36 0c-.85-2.7-3.37-4.67-6.36-4.67-2.99 0-5.51 1.97-6.36 4.67.85 2.7 3.37 4.67 6.36 4.67 2.99 0 5.51-1.97 6.36-4.67Z"
        stroke="currentColor"
        stroke-width="1.33"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>
</template>
