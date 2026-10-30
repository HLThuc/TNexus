<script setup lang="ts">
import { ref } from 'vue'

type LoginResponse = {
  message?: string | string[]
  accessToken?: string
  access_token?: string
  token?: string
  refreshToken?: string
  refresh_token?: string
  data?: LoginResponse
}

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const isSubmitting = ref(false)
const feedback = ref<{ type: 'error' | 'success'; message: string } | null>(null)

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1').replace(
  /\/$/,
)

function messageFromResponse(payload: LoginResponse, fallback: string): string {
  if (Array.isArray(payload.message)) return payload.message.join(' ')
  return payload.message || fallback
}

function saveTokens(payload: LoginResponse): void {
  const result = payload.data ?? payload
  const accessToken = result.accessToken ?? result.access_token ?? result.token
  const refreshToken = result.refreshToken ?? result.refresh_token

  if (accessToken) sessionStorage.setItem('tnexus_access_token', accessToken)
  if (refreshToken) sessionStorage.setItem('tnexus_refresh_token', refreshToken)
}

async function submitLogin(): Promise<void> {
  isSubmitting.value = true
  feedback.value = null

  try {
    const response = await fetch(`${apiBaseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value.trim(), password: password.value }),
    })
    const payload = (await response.json().catch(() => ({}))) as LoginResponse

    if (!response.ok) {
      throw new Error(
        messageFromResponse(payload, 'Unable to sign in. Check your details and try again.'),
      )
    }

    saveTokens(payload)
    feedback.value = {
      type: 'success',
      message: 'You’re signed in. Your workspace is ready.',
    }
  } catch (error) {
    feedback.value = {
      type: 'error',
      message:
        error instanceof TypeError
          ? 'Could not reach the server. Check your connection and API URL.'
          : error instanceof Error
            ? error.message
            : 'Something went wrong. Please try again.',
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <header class="topbar">
      <a class="brand" href="/" aria-label="TNexus home">
        <span class="brand-mark" aria-hidden="true">T</span>
        <span class="brand-name">Nexus</span>
      </a>

      <p class="support-copy">
        Need a hand?
        <a href="mailto:support@thuchl.io.vn" class="support-link">
          Contact support <span aria-hidden="true">↗</span>
        </a>
      </p>
    </header>

    <main class="login-main">
      <section class="login-card" aria-labelledby="login-title">
        <div class="intro">
          <p class="eyebrow">YOUR WORKSPACE</p>
          <h1 id="login-title">Welcome back.</h1>
          <p class="subtitle">Log in to your TNexus workspace.</p>
        </div>

        <form class="login-form" @submit.prevent="submitLogin">
          <label class="field-label" for="email">Email</label>
          <input
            id="email"
            v-model="email"
            class="text-input"
            type="email"
            name="email"
            autocomplete="email"
            placeholder="you@company.com"
            required
          />

          <div class="password-label-row">
            <label class="field-label" for="password">Password</label>
          </div>
          <div class="password-input-wrap">
            <input
              id="password"
              v-model="password"
              class="text-input password-input"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              autocomplete="current-password"
              placeholder="Enter your password"
              required
            />
            <button
              class="visibility-button"
              type="button"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linejoin="round"
                />
                <circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7" />
              </svg>
            </button>
          </div>

          <button class="submit-button" type="submit" :disabled="isSubmitting">
            <span v-if="isSubmitting" class="spinner" aria-hidden="true"></span>
            {{ isSubmitting ? 'Signing in…' : 'Login' }}
          </button>

          <p
            v-if="feedback"
            class="feedback"
            :class="`feedback--${feedback.type}`"
            role="status"
            aria-live="polite"
          >
            {{ feedback.message }}
          </p>
        </form>

        <div class="form-links">
          <a
            href="#forgot-password"
            @click.prevent="
              feedback = { type: 'error', message: 'Password recovery is not connected yet.' }
            "
          >
            Forgot password?
          </a>
          <p>
            New to TNexus?
            <a
              href="#register"
              @click.prevent="
                feedback = { type: 'error', message: 'Registration is not connected yet.' }
              "
            >
              Register
            </a>
          </p>
        </div>
      </section>
    </main>

    <footer class="footer">
      <p>© 2026 TNexus. All rights reserved.</p>
      <nav aria-label="Legal">
        <a href="#privacy">Privacy policy</a>
        <a href="#terms">Terms of service</a>
      </nav>
    </footer>
  </div>
</template>

<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');

:root {
  font-family:
    'DM Sans',
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
  color: #1b1d2b;
  background: #fff;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-optical-sizing: auto;
  font-weight: 400;
}

* {
  box-sizing: border-box;
}

body {
  min-width: 320px;
  min-height: 100vh;
  margin: 0;
}

button,
input {
  font: inherit;
}

a {
  color: inherit;
  text-decoration: none;
}

.login-page {
  display: flex;
  min-height: 100vh;
  flex-direction: column;
  background: #fff;
}

.topbar,
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28px clamp(24px, 3.35vw, 52px);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.brand-mark {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: #5146ce;
  color: #fff;
  font-size: 24px;
  font-weight: 700;
  line-height: 1;
}

.brand-name {
  font-size: 23px;
  font-weight: 500;
  letter-spacing: -0.8px;
}

.support-copy {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: #777d91;
  font-size: 14px;
}

.support-link,
.form-links a {
  color: #4f46c7;
  font-weight: 600;
}

.support-link span {
  margin-left: 4px;
}

.login-main {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 36px 20px 72px;
}

.login-card {
  width: min(100%, 400px);
  margin-top: -6px;
}

.intro {
  margin-bottom: 32px;
}

.eyebrow {
  margin: 0 0 12px;
  color: #5146ce;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1.35px;
}

.intro h1 {
  margin: 0 0 8px;
  font-size: 33px;
  font-weight: 700;
  letter-spacing: -1.15px;
  line-height: 1.2;
}

.subtitle {
  margin: 0;
  color: #777d91;
  font-size: 15px;
}

.login-form {
  display: flex;
  flex-direction: column;
}

.field-label {
  margin-bottom: 8px;
  color: #202233;
  font-size: 14px;
  font-weight: 500;
}

.text-input {
  width: 100%;
  height: 52px;
  padding: 0 16px;
  border: 1px solid #dce0e9;
  border-radius: 8px;
  outline: none;
  background: #fff;
  color: #202233;
  font-size: 14px;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.text-input::placeholder {
  color: #9aa0b1;
}

.text-input:focus {
  border-color: #655bd4;
  box-shadow: 0 0 0 3px rgb(81 70 206 / 12%);
}

.password-label-row {
  display: flex;
  justify-content: space-between;
  margin-top: 21px;
}

.password-input-wrap {
  position: relative;
}

.password-input {
  padding-right: 50px;
}

.visibility-button {
  position: absolute;
  top: 50%;
  right: 13px;
  display: grid;
  width: 28px;
  height: 28px;
  transform: translateY(-50%);
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #777d91;
  cursor: pointer;
}

.visibility-button:hover {
  background: #f5f4fd;
  color: #5146ce;
}

.visibility-button svg {
  width: 19px;
  height: 19px;
}

.submit-button {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 23px;
  border: 0;
  border-radius: 8px;
  background: #5146ce;
  color: #fff;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
  transition:
    background 150ms ease,
    transform 150ms ease;
}

.submit-button:hover:not(:disabled) {
  transform: translateY(-1px);
  background: #4339b5;
}

.submit-button:focus-visible,
.visibility-button:focus-visible,
a:focus-visible {
  outline: 3px solid rgb(81 70 206 / 30%);
  outline-offset: 3px;
}

.submit-button:disabled {
  cursor: wait;
  opacity: 0.75;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgb(255 255 255 / 45%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 700ms linear infinite;
}

.feedback {
  margin: 14px 0 0;
  padding: 11px 13px;
  border-radius: 7px;
  font-size: 13px;
  line-height: 1.5;
}

.feedback--error {
  background: #fff1f0;
  color: #b42318;
}

.feedback--success {
  background: #ecf8f2;
  color: #087443;
}

.form-links {
  margin-top: 28px;
  text-align: center;
  font-size: 14px;
}

.form-links > a {
  display: inline-block;
  margin-bottom: 24px;
}

.form-links p {
  margin: 0;
  color: #777d91;
}

.form-links a:hover,
.support-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.footer {
  color: #858b9d;
  font-size: 12px;
}

.footer p {
  margin: 0;
}

.footer nav {
  display: flex;
  gap: 28px;
}

.footer a:hover {
  color: #4f46c7;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 520px) {
  .topbar {
    padding: 22px 20px;
  }

  .brand-name {
    font-size: 20px;
  }

  .support-copy {
    gap: 4px;
    font-size: 12px;
  }

  .login-main {
    padding: 32px 24px 48px;
  }

  .intro h1 {
    font-size: 30px;
  }

  .footer {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
    padding: 20px 24px;
  }

  .footer nav {
    gap: 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
