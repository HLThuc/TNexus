<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import AuthShell from '@/components/AuthShell.vue'
import { postAuth } from '@/services/auth'

const email = ref('')
const emailError = ref('')
const isSubmitting = ref(false)
const feedback = ref<{ type: 'error' | 'success'; message: string } | null>(null)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function sendResetLink(): Promise<void> {
  feedback.value = null
  if (!emailPattern.test(email.value.trim())) {
    emailError.value = 'Please enter a valid email address.'
    return
  }
  emailError.value = ''
  isSubmitting.value = true
  try {
    await postAuth('/auth/forgot-password', { email: email.value.trim() })
    feedback.value = { type: 'success', message: 'Reset link sent to your email.' }
  } catch (error) {
    feedback.value = {
      type: 'error',
      message:
        error instanceof Error ? error.message : 'Unable to send the reset link. Please try again.',
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <AuthShell>
    <header class="auth-heading">
      <h1>Forgot password?</h1>
      <p>Enter your email address and we’ll send you a link to reset your password.</p>
    </header>

    <section class="auth-card" aria-label="Request a password reset">
      <form class="auth-form" novalidate @submit.prevent="sendResetLink">
        <div class="auth-field">
          <label class="auth-label auth-label--compact" for="forgot-email">Email</label>
          <input
            id="forgot-email"
            v-model="email"
            class="auth-input"
            :class="{ 'auth-input--invalid': emailError }"
            type="email"
            autocomplete="email"
            placeholder="you@company.com"
            @input="emailError = ''"
            required
          />
          <p v-if="emailError" class="auth-field-error" role="alert">{{ emailError }}</p>
        </div>

        <p
          v-if="feedback"
          class="auth-feedback"
          :class="`auth-feedback--${feedback.type}`"
          role="status"
          aria-live="polite"
        >
          {{ feedback.message }}
        </p>

        <button class="auth-submit" type="submit" :disabled="isSubmitting">
          <span v-if="isSubmitting" class="auth-spinner" aria-hidden="true"></span>
          {{ isSubmitting ? 'Sending…' : 'Send Reset Link' }}
        </button>
      </form>
      <div class="auth-links">
        <p>Remember your password? <RouterLink to="/login">Login</RouterLink></p>
      </div>
    </section>
  </AuthShell>
</template>

<style scoped>
.auth-card {
  padding-top: 32px;
  padding-bottom: 32px;
}
</style>
