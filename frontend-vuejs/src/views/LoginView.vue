<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthShell from '@/components/AuthShell.vue'
import PasswordVisibilityToggle from '@/components/PasswordVisibilityToggle.vue'
import { postAuth, saveAuthTokens, type ApiPayload } from '@/services/auth'

const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const rememberMe = ref(localStorage.getItem('tnexus_remember_me') === 'true')
const showPassword = ref(false)
const isSubmitting = ref(false)
const feedback = ref<{ type: 'error' | 'success'; message: string } | null>(null)

const notice = computed(() => {
  switch (route.query.notice) {
    case 'registered':
      return 'Your account has been created. You can now sign in.'
    case 'password-reset':
      return 'Your password has been reset. Sign in with your new password.'
    case 'invalid-reset-link':
      return 'That password reset link is invalid or incomplete. Request a new one below.'
    default:
      return ''
  }
})

async function submitLogin(): Promise<void> {
  isSubmitting.value = true
  feedback.value = null
  try {
    const payload = await postAuth('/auth/login', {
      email: email.value.trim(),
      password: password.value,
    })
    const result = (payload.data ?? payload) as ApiPayload
    if (!result.accessToken && !result.token) {
      throw new Error('The server did not return an access token. Please try again.')
    }
    saveAuthTokens(payload, rememberMe.value)
    await router.push({ name: 'dashboard' })
  } catch (error) {
    feedback.value = {
      type: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'Unable to sign in. Check your details and try again.',
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <AuthShell>
    <header class="auth-heading">
      <h1>Welcome back.</h1>
      <p>Log in to your TNexus workspace.</p>
    </header>

    <section class="auth-card" aria-label="Log in to TNexus">
      <div v-if="notice" class="auth-success-banner" role="status">{{ notice }}</div>
      <form class="auth-form" @submit.prevent="submitLogin">
        <div class="auth-field">
          <label class="auth-label" for="login-email">Email</label>
          <input
            id="login-email"
            v-model="email"
            class="auth-input"
            type="email"
            name="email"
            autocomplete="email"
            placeholder="you@company.com"
            required
          />
        </div>

        <div class="auth-field">
          <div class="auth-label-row">
            <label class="auth-label" for="login-password">Password</label>
          </div>
          <div class="auth-input-wrap">
            <input
              id="login-password"
              v-model="password"
              class="auth-input auth-input--with-action"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              autocomplete="current-password"
              placeholder="Enter your password"
              required
            />
            <PasswordVisibilityToggle v-model="showPassword" />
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
          {{ isSubmitting ? 'Signing in…' : 'Login' }}
        </button>

        <label class="auth-remember">
          <input v-model="rememberMe" type="checkbox" name="rememberMe" />
          <span>Remember me</span>
        </label>
      </form>

      <nav class="auth-links auth-links--stacked" aria-label="Account links">
        <RouterLink to="/forgot-password">Forgot password?</RouterLink>
        <p>New to TNexus? <RouterLink to="/register">Register</RouterLink></p>
      </nav>
    </section>
  </AuthShell>
</template>
