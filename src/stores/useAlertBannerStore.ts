import { create } from 'zustand'
import type { InboxItem } from '@/types/notification'

// 앱 안 알림 배너 한 장. local이면 서버 알림함에 없는 기기 알림(측정 시각)이라 읽음 처리 안 함
export type AlertBannerItem = InboxItem & { local?: boolean }

// 지금 화면 위에 보이는 앱 안 알림 배너. 새 알림이 오면 앞 배너를 바꿈
export const useAlertBannerStore = create<{ item: AlertBannerItem | null }>()(() => ({
  item: null,
}))

export function showAlertBanner(item: AlertBannerItem) {
  useAlertBannerStore.setState({ item })
}

export function hideAlertBanner() {
  useAlertBannerStore.setState({ item: null })
}
