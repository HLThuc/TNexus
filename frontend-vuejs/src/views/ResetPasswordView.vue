<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthShell from '@/components/AuthShell.vue'
import PasswordVisibilityToggle from '@/components/PasswordVisibilityToggle.vue'
import { postAuth } from '@/services/auth'

const route = useRoute()
const router = useRouter()
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const isSubmitting = ref(false)
const feedback = ref<{ type: 'error' | 'success'; message: string } | null>(null)
const email = typeof route.query.email === 'string' ? route.query.email : ''
const token = typeof route.query.token === 'string' ? route.query.token : ''

onMounted(() => {
  if (!email || !token) {
    void router.replace({ name: 'login', query: { notice: 'invalid-reset-link' } })
  }
})

async function resetPassword(): Promise<void> {
  feedback.value = null
  if (!password.value || !confirmPassword.value) {
    feedback.value = { type: 'error', message: 'Please enter and confirm your new password.' }
    return
  }
  if (password.value !== confirmPassword.value) {
    feedback.value = { type: 'error', message: 'Passwords do not match.' }
    return
  }

  isSubmitting.value = true
  try {
    await postAuth('/auth/reset-password', {
      email,
      token,
      newPassword: password.value,
    })
    await router.push({ name: 'login', query: { notice: 'password-reset' } })
  } catch (error) {
    feedback.value = {
      type: 'error',
      message:
        error instanceof Error ? error.message : 'Unable to reset your password. Please try again.',
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <AuthShell>
    <header class="auth-heading">
      <h1>Set new password</h1>
      <p>Your new password should be different from previously used passwords.</p>
    </header>

    <section class="auth-card" aria-label="Set a new password">
      <form class="auth-form" @submit.prevent="resetPassword">
        <div class="auth-field">
          <label class="auth-label" for="new-password">New password</label>
          <div class="auth-input-wrap">
            <input
              id="new-password"
              v-model="password"
              class="auth-input auth-input--with-action"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="Enter your new password"
              required
            />
            <PasswordVisibilityToggle v-model="showPassword" />
          </div>
        </div>

        <div class="auth-field">
          <label class="auth-label" for="confirm-new-password">Confirm new password</label>
          <div class="auth-input-wrap">
            <input
              id="confirm-new-password"
              v-model="confirmPassword"
              class="auth-input auth-input--with-action"
              :type="showConfirmPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="Re-enter your new password"
              required
            />
            <PasswordVisibilityToggle v-model="showConfirmPassword" />
          </div>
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
          {{ isSubmitting ? 'Updating…' : 'Set New Password' }}
        </button>
      </form>
      <div class="auth-links"><RouterLink to="/login">Back to login</RouterLink></div>
    </section>
  </AuthShell>
</template>
