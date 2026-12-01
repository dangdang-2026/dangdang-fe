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

// 서버가 확정한 마지막 값. 저장 실패 후 서버 조회도 안 되면 낙관적 값이 아니라 이 값으로 되돌림
const confirmed: Partial<NotificationPreferences> = {}

// 서버 알림 설정으로 바꿈. 다른 기기에서 바꾼 설정도 반영. 권한 안내 여부는 기기 값 유지
export async function syncNotificationSettings() {
  const settings = await getNotificationPreferences()
  useNotificationStore.setState(settings)
  Object.assign(confirmed, settings)
}

// 칸별 가장 최근 저장 요청 순번. 실패 복구가 더 최신 저장을 덮지 않게 비교용
let saveSeq = 0
const latestSaveSeq = new Map<keyof NotificationPreferences, number>()

// 화면엔 바로 바꾸고 서버에 저장. 실패하면 바꾼 칸만 되돌림(그사이 더 최신 저장이 끼면 그 칸은 건너뜀)
export async function saveNotificationSettings(changes: Partial<NotificationPreferences>) {
  const keys = Object.keys(changes) as (keyof NotificationPreferences)[]
  const seq = ++saveSeq
  keys.forEach((key) => latestSaveSeq.set(key, seq))
  const state = useNotificationStore.getState()
  const previous = Object.fromEntries(
    keys.map((key) => [key, state[key]]),
  ) as Partial<NotificationPreferences>
  useNotificationStore.setState(changes)
  try {
    await updateNotificationPreferences(changes)
    // 서버가 받아들인 값이니 확정값으로 기록
    Object.assign(confirmed, changes)
  } catch (error) {
    // 이 요청이 바꾼 칸 중, 아직 더 최근 저장이 끼지 않은 칸만 복구 대상(최신 저장이 그 칸의 주인)
    const own = () => keys.filter((key) => latestSaveSeq.get(key) === seq)
    if (own().length > 0) {
      try {
        const server = await getNotificationPreferences()
        // 서버 조회 사이에 새 저장이 끼었을 수 있어, 적용 직전 own()으로 한 번 더 거름
        const applied = own()
        if (applied.length > 0) {
          const restored = Object.fromEntries(applied.map((key) => [key, server[key]]))
          useNotificationStore.setState(restored)
          Object.assign(confirmed, restored)
        }
      } catch {
        // 서버도 못 읽으면 낙관적 previous가 아니라 서버가 확정한 값으로(확정값 없는 칸만 previous)
        const restored = Object.fromEntries(
          own().map((key) => [key, key in confirmed ? confirmed[key] : previous[key]]),
        )
        if (Object.keys(restored).length > 0) useNotificationStore.setState(restored)
      }
    }
    throw error
  }
}
