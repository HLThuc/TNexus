import { createDevice as createDeviceRequest } from '@/services/devices'
import { getAllUsers, getCurrentUser } from '@/services/users'
import type { UserProfile } from '@/types/user'
import { ref } from 'vue'

export function useCreateDevice() {
  const deviceName = ref('')
  const ownerUsers = ref<UserProfile[]>([])
  const selectedOwnerId = ref('')
  const errorMessage = ref('')
  const ownerError = ref('')
  const isSaving = ref(false)
  const isLoadingUsers = ref(false)
  const usersLoaded = ref(false)
  let currentUser: UserProfile | null = null

  async function loadCurrentUser(): Promise<void> {
    try {
      currentUser = await getCurrentUser()
      if (!currentUser) return

      if (!ownerUsers.value.some((user) => user.id === currentUser?.id)) {
        ownerUsers.value = [currentUser, ...ownerUsers.value]
      }
      if (!selectedOwnerId.value) selectedOwnerId.value = currentUser.id
    } catch {
      // Creation remains available without the optional profile lookup.
    }
  }

  async function loadOwnerUsers(): Promise<void> {
    if (usersLoaded.value || isLoadingUsers.value) return

    isLoadingUsers.value = true
    ownerError.value = ''
    try {
      const users = await getAllUsers()
      ownerUsers.value = users
      if (currentUser && !users.some((user) => user.id === currentUser?.id)) {
        ownerUsers.value.unshift(currentUser)
      }
      usersLoaded.value = true
    } catch (error) {
      ownerError.value = error instanceof Error ? error.message : 'Unable to load owners.'
    } finally {
      isLoadingUsers.value = false
    }
  }

  async function createDevice(): Promise<boolean> {
    const name = deviceName.value.trim()
    if (!name) {
      errorMessage.value = 'Enter a device name to continue.'
      return false
    }

    isSaving.value = true
    errorMessage.value = ''
    try {
      await createDeviceRequest(name, selectedOwnerId.value || undefined)
      return true
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : 'Unable to create this device.'
      return false
    } finally {
      isSaving.value = false
    }
  }

  return {
    deviceName,
    ownerUsers,
    selectedOwnerId,
    errorMessage,
    ownerError,
    isSaving,
    isLoadingUsers,
    loadCurrentUser,
    loadOwnerUsers,
    createDevice,
  }
}
