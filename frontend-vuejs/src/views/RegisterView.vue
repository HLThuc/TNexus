<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import AuthShell from '@/components/AuthShell.vue'
import PasswordVisibilityToggle from '@/components/PasswordVisibilityToggle.vue'
import { postAuth } from '@/services/auth'

const router = useRouter()
const name = ref('')
const email = ref('')
const otp = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const isSendingOtp = ref(false)
const isRegistering = ref(false)
const emailError = ref('')
const feedback = ref<{ type: 'error' | 'success'; message: string } | null>(null)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(): boolean {
  if (!emailPattern.test(email.value.trim())) {
    emailError.value = 'Please enter a valid email address.'
    return false
  }
  emailError.value = ''
  return true
}

async function sendOtp(): Promise<void> {
  feedback.value = null
  if (!validateEmail()) return
  isSendingOtp.value = true
  try {
    await postAuth('/auth/send-otp', { email: email.value.trim() })
    feedback.value = { type: 'success', message: 'OTP sent. Check your email for the code.' }
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error instanceof Error ? error.message : 'Unable to send OTP. Please try again.',
    }
  } finally {
    isSendingOtp.value = false
  }
}

async function register(): Promise<void> {
  feedback.value = null
  if (!validateEmail()) return
  if (!name.value.trim() || !otp.value.trim() || !password.value || !confirmPassword.value) {
    feedback.value = { type: 'error', message: 'Please complete every field.' }
    return
  }
  if (password.value !== confirmPassword.value) {
    feedback.value = { type: 'error', message: 'Passwords do not match.' }
    return
  }

  isRegistering.value = true
  try {
    await postAuth('/auth/register', {
      email: email.value.trim(),
      name: name.value.trim(),
      password: password.value,
      otp: otp.value.trim(),
    })
    await router.push({ name: 'login', query: { notice: 'registered' } })
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error instanceof Error ? error.message : 'Unable to register. Please try again.',
    }
  } finally {
    isRegistering.value = false
  }
}
</script>

<template>
  <AuthShell>
    <header class="auth-heading">
      <h1>Create your account.</h1>
      <p>Sign up for your TNexus workspace.</p>
    </header>

    <section class="auth-card" aria-label="Create your account">
      <form class="auth-form register-form" novalidate @submit.prevent="register">
        <div class="auth-field">
          <label class="auth-label auth-label--compact" for="name">Name</label>
          <input
            id="name"
            v-model="name"
            class="auth-input"
            autocomplete="name"
            placeholder="e.g. John Doe"
            required
          />
        </div>

        <div class="auth-field">
          <label class="auth-label auth-label--compact" for="register-email">Email</label>
          <input
            id="register-email"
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

        <div class="auth-field">
          <div class="auth-label-row">
            <label class="auth-label auth-label--compact" for="otp">OTP</label>
            <span class="auth-hint">Click ‘Send OTP’ to receive a code</span>
          </div>
          <div class="auth-input-wrap">
            <input
              id="otp"
              v-model="otp"
              class="auth-input auth-input--otp"
              inputmode="numeric"
              autocomplete="one-time-code"
              placeholder="Enter OTP from your email"
              required
            />
            <button
              class="auth-inline-action"
              type="button"
              :disabled="isSendingOtp"
              @click="sendOtp"
            >
              {{ isSendingOtp ? 'Sending…' : 'Send OTP' }}
            </button>
          </div>
        </div>

        <div class="auth-field">
          <label class="auth-label auth-label--compact" for="register-password">Password</label>
          <div class="auth-input-wrap">
            <input
              id="register-password"
              v-model="password"
              class="auth-input auth-input--with-action"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="Enter your password"
              required
            />
            <PasswordVisibilityToggle v-model="showPassword" />
          </div>
        </div>

        <div class="auth-field">
          <label class="auth-label auth-label--compact" for="confirm-password"
            >Confirm password</label
          >
          <div class="auth-input-wrap">
            <input
              id="confirm-password"
              v-model="confirmPassword"
              class="auth-input auth-input--with-action"
              :type="showConfirmPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="Re-enter your password"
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

        <button class="auth-submit" type="submit" :disabled="isRegistering">
          <span v-if="isRegistering" class="auth-spinner" aria-hidden="true"></span>
          {{ isRegistering ? 'Creating account…' : 'Register' }}
        </button>
      </form>
      <div class="auth-links">
        <p>Already have an account? <RouterLink to="/login">Login</RouterLink></p>
      </div>
    </section>
  </AuthShell>
</template>

<style scoped>
.register-form {
  gap: 15px;
}
.auth-input--invalid {
  border-color: #b42318;
}
.auth-card {
  padding-top: 30px;
  padding-bottom: 30px;
}
</style>
