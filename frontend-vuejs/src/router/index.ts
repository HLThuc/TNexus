import DashboardView from '@/views/DashboardView.vue'
import DevicesView from '@/views/DevicesView.vue'
import ForgotPasswordView from '@/views/ForgotPasswordView.vue'
import LoginView from '@/views/LoginView.vue'
import MqttLabView from '@/views/MqttLabView.vue'
import RegisterView from '@/views/RegisterView.vue'
import ResetPasswordView from '@/views/ResetPasswordView.vue'
import RuleDetailView from '@/views/RuleDetailView.vue'
import RulesView from '@/views/RulesView.vue'
import SettingsView from '@/views/SettingsView.vue'
import UsersView from '@/views/UsersView.vue'
import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/dashboard',
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
    },
    {
      path: '/register',
      name: 'register',
      component: RegisterView,
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: ForgotPasswordView,
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: ResetPasswordView,
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { title: 'Dashboard' },
    },
    {
      path: '/devices',
      name: 'devices',
      component: DevicesView,
      meta: { title: 'Devices' },
    },
    {
      path: '/rules',
      name: 'rules',
      component: RulesView,
      meta: { title: 'Rules' },
    },
    {
      path: '/rules/new',
      name: 'rule-create',
      component: RuleDetailView,
      meta: { title: 'Create rule' },
    },
    {
      path: '/rules/:id',
      name: 'rule-detail',
      component: RuleDetailView,
      meta: { title: 'Rules' },
    },
    {
      path: '/users',
      name: 'users',
      component: UsersView,
      meta: { title: 'Users' },
    },
    {
      path: '/mqtt-lab',
      name: 'mqtt-lab',
      component: MqttLabView,
      meta: { title: 'MQTT Lab' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
      meta: { title: 'Settings' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

export default router
