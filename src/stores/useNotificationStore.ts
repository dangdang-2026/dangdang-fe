import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '@/api/notificationPreferences'

export type NotificationSettings = {
  // 식사 시작 후 병원 기준 시간에 측정 알림
  measure: boolean
  // 못 봤을 때 10분 뒤 한 번 더
  remind: boolean
  // 잠금화면에 혈당·식사 내용 안 씀. 기본 켜짐
  hideOnLockScreen: boolean
}

type NotificationState = NotificationSettings & {
  // 공복 측정 알림 시각. 식사 시작이 없어 정한 시각에 알림. 예: 07:00
  fastingTime: string
  // 첫 식사 시작 때 알림 허용을 물어봤는지. 한 번만
  permissionAsked: boolean
  markPermissionAsked: () => void
  updateSettings: (changes: Partial<NotificationSettings>) => void
  setFastingTime: (time: string) => void
}

// 알림 설정값만 기기에 저장. 실제 발송은 푸시 연동 후
export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      measure: true,
      remind: true,
      hideOnLockScreen: true,
      fastingTime: '07:00',
      permissionAsked: false,
      markPermissionAsked: () => set({ permissionAsked: true }),
      updateSettings: (changes) => set(changes),
      setFastingTime: (fastingTime) => set({ fastingTime }),
    }),
    { name: 'dangdang-notification' },
  ),
)

// 서버 알림 설정으로 바꿈. 다른 기기에서 바꾼 설정도 반영. 권한 안내 여부는 기기 값 유지
export async function syncNotificationSettings() {
  const settings = await getNotificationPreferences()
  useNotificationStore.setState(settings)
}

// 화면엔 바로 바꾸고 서버에 저장. 실패하면 바꾼 칸만 원래 값으로 되돌림
export async function saveNotificationSettings(changes: Partial<NotificationPreferences>) {
  const state = useNotificationStore.getState()
  const previous = Object.fromEntries(
    Object.keys(changes).map((key) => [key, state[key as keyof NotificationPreferences]]),
  )
  useNotificationStore.setState(changes)
  try {
    await updateNotificationPreferences(changes)
  } catch (error) {
    // 동시 저장 중 늦게 실패해도 다른 칸(진행 중 저장)을 덮지 않게, 바꾼 칸만 서버 최신값으로 되돌림
    try {
      const server = await getNotificationPreferences()
      const restored = Object.fromEntries(
        Object.keys(changes).map((key) => [key, server[key as keyof NotificationPreferences]]),
      )
      useNotificationStore.setState(restored)
    } catch {
      // 서버도 못 읽으면 그때만 바꾼 칸을 원래 값으로
      useNotificationStore.setState(previous)
    }
    throw error
  }
}
