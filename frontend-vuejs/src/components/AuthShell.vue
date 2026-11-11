<template>
  <div class="auth-page">
    <header class="auth-topbar">
      <RouterLink class="brand" to="/login" aria-label="TNexus home">
        <span class="brand-mark" aria-hidden="true">T</span>
        <span class="brand-name">Nexus</span>
      </RouterLink>

      <p class="support-copy">
        Need a hand?
        <a href="mailto:support@thuchl.io.vn" class="support-link">
          Contact support <span aria-hidden="true">↗</span>
        </a>
      </p>
    </header>

    <main class="auth-main">
      <section class="auth-content">
        <slot />
      </section>
    </main>

    <footer class="auth-footer">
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
  color: #171b2c;
  background: #fff;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-weight: 400;
  font-optical-sizing: auto;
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

button:focus-visible,
a:focus-visible,
input:focus-visible {
  outline: 3px solid rgb(79 70 229 / 28%);
  outline-offset: 3px;
}

.auth-page {
  display: flex;
  min-height: 100vh;
  flex-direction: column;
  background: #fff;
}

.auth-topbar,
.auth-footer {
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
  background: #4f46c7;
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
.auth-links a,
.auth-inline-link {
  color: #4f46e5;
  font-weight: 600;
}

.support-link span {
  margin-left: 4px;
}

.auth-main {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 28px 20px 54px;
}

.auth-content {
  width: min(100%, 448px);
  margin-top: -6px;
}

.auth-heading {
  margin: 0 auto 28px;
  text-align: center;
}

.auth-heading h1 {
  margin: 0 0 8px;
  font-size: 33px;
  font-weight: 700;
  letter-spacing: -1.15px;
  line-height: 1.2;
}

.auth-heading p {
  max-width: 440px;
  margin: 0 auto;
  color: #777d91;
  font-size: 15px;
  line-height: 1.5;
}

.auth-card {
  padding: 32px;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  background: #fff;
  box-shadow:
    0 18px 28px -18px rgb(63 84 125 / 30%),
    0 8px 14px -10px rgb(63 84 125 / 20%);
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.auth-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
}

.auth-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.auth-label {
  color: #202233;
  font-size: 14px;
  font-weight: 500;
}

.auth-label--compact {
  color: #334155;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.35px;
  text-transform: uppercase;
}

.auth-hint {
  color: #94a3b8;
  font-size: 11px;
  text-align: right;
}

.auth-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.auth-input {
  width: 100%;
  height: 42px;
  padding: 0 14px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  outline: none;
  background: #fff;
  color: #202233;
  font-size: 14px;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.auth-input::placeholder {
  color: #94a3b8;
}

.auth-input:focus {
  border-color: #655bd4;
  box-shadow: 0 0 0 3px rgb(81 70 206 / 12%);
}

.auth-input--with-action {
  padding-right: 50px;
}

.auth-input--otp {
  padding-right: 96px;
}

.auth-visibility {
  position: absolute;
  right: 8px;
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
}

.auth-visibility:hover {
  background: #f5f4fd;
  color: #5146ce;
}

.auth-visibility svg {
  width: 17px;
  height: 17px;
}

.auth-inline-action {
  position: absolute;
  right: 5px;
  min-height: 29px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: #4f46e5;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}

.auth-inline-action:disabled {
  cursor: wait;
  opacity: 0.65;
}

.auth-submit {
  display: flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 9px;
  margin-top: 2px;
  border: 0;
  border-radius: 8px;
  background: #4f46e5;
  color: #fff;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
  transition:
    background 150ms ease,
    transform 150ms ease;
}

.auth-submit:hover:not(:disabled) {
  transform: translateY(-1px);
  background: #4338ca;
}

.auth-submit:disabled {
  cursor: wait;
  opacity: 0.75;
}

.auth-remember {
  display: inline-flex;
  min-height: 20px;
  align-items: center;
  gap: 10px;
  margin-top: -6px;
  color: #475569;
  cursor: pointer;
  font-size: 14px;
}

.auth-remember input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: #4f46e5;
  cursor: pointer;
}

.auth-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgb(255 255 255 / 45%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: auth-spin 700ms linear infinite;
}

.auth-feedback {
  margin: 0;
  padding: 11px 13px;
  border-radius: 7px;
  font-size: 13px;
  line-height: 1.5;
}

.auth-feedback--error {
  background: #fff1f0;
  color: #b42318;
}

.auth-feedback--success {
  background: #ecf8f2;
  color: #087443;
}

.auth-field-error {
  margin: -2px 0 0;
  color: #b42318;
  font-size: 12px;
}

.auth-links {
  margin-top: 24px;
  color: #777d91;
  font-size: 14px;
  text-align: center;
}

.auth-links p {
  margin: 0;
}

.auth-links a:hover,
.support-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.auth-links--stacked {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.auth-footer {
  color: #858b9d;
  font-size: 12px;
}

.auth-footer p {
  margin: 0;
}

.auth-footer nav {
  display: flex;
  gap: 28px;
}

.auth-footer a:hover {
  color: #4f46c7;
}

.auth-success-banner {
  margin-bottom: 18px;
  padding: 11px 13px;
  border-radius: 8px;
  background: #ecf8f2;
  color: #087443;
  font-size: 13px;
}

@keyframes auth-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 520px) {
  .auth-topbar {
    padding: 22px 20px;
  }
  .brand-name {
    font-size: 20px;
  }
  .support-copy {
    gap: 4px;
    font-size: 12px;
  }
  .auth-main {
    padding: 24px 20px 40px;
  }
  .auth-content {
    margin-top: 0;
  }
  .auth-heading h1 {
    font-size: 30px;
  }
  .auth-card {
    padding: 24px 20px;
  }
  .auth-footer {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
    padding: 20px 24px;
  }
  .auth-footer nav {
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
