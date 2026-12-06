import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getNotifications, readNotification } from '@/api/notifications'
import type { InboxItem } from '@/types/notification'

type InboxState = {
  // 최신 순
  items: InboxItem[]
  // 기기에선 읽었는데 서버 읽음 처리가 아직 안 끝난 알림. 동기화가 안 읽음으로 덮지 않게 남겨 다시 보냄
  unsentReadIds: string[]
  markRead: (id: string, now?: Date) => void
  markAllRead: (now?: Date) => void
}

// 서버 알림함을 받아 기기에도 저장. 오프라인에서도 마지막 목록을 보여 줌
export const useInboxStore = create<InboxState>()(
  persist(
    (set) => ({
      items: [],
      unsentReadIds: [],
      markRead: (id, now = new Date()) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.id === id && !item.readAt ? { ...item, readAt: now.toISOString() } : item,
          ),
        })),
      markAllRead: (now = new Date()) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.readAt ? item : { ...item, readAt: now.toISOString() },
          ),
        })),
    }),
    { name: 'dangdang-inbox' },
  ),
)

// 서버 알림함 목록으로 바꿈. 받는 사이 실시간으로 들어온 알림은 목록에 없어도 남김
export async function syncInbox() {
  const before = new Set(useInboxStore.getState().items.map((item) => item.id))
  const items = await getNotifications()
  useInboxStore.setState((state) => {
    const fetched = new Set(items.map((item) => item.id))
    const arrived = state.items.filter((item) => !before.has(item.id) && !fetched.has(item.id))
    const unsent = new Set(state.unsentReadIds)
    const localReadAt = new Map(state.items.map((item) => [item.id, item.readAt]))
    // 서버에 아직 읽음이 안 간 알림은 기기 읽음 시각 유지
    const merged = items.map((item) =>
      !item.readAt && unsent.has(item.id)
        ? { ...item, readAt: localReadAt.get(item.id) ?? new Date().toISOString() }
        : item,
    )
    // 요청 전부터 있었는데 서버에 없어진 알림만 다시 보내지 않음. 받는 사이 온 알림은 다음 동기화 때 확인
    const unsentReadIds = state.unsentReadIds.filter((id) => fetched.has(id) || !before.has(id))
    return { items: [...arrived, ...merged], unsentReadIds }
  })
  sendUnsentReads()
}

// 읽음을 서버에 보냄. 성공하면 못 보낸 목록에서 뺌, 실패하면 남겨 다음 동기화 때 다시
function sendRead(id: string) {
  useInboxStore.setState((state) => ({
    unsentReadIds: state.unsentReadIds.includes(id)
      ? state.unsentReadIds
      : [...state.unsentReadIds, id],
  }))
  readNotification(id)
    .then(() =>
      useInboxStore.setState((state) => ({
        unsentReadIds: state.unsentReadIds.filter((item) => item !== id),
      })),
    )
    .catch(() => {})
}

function sendUnsentReads() {
  for (const id of useInboxStore.getState().unsentReadIds) sendRead(id)
}

// 실시간으로 받은 알림을 맨 위에. 이미 있는 알림 번호면 넣지 않음. 새로 넣었으면 true
export function receiveInboxItem(item: InboxItem) {
  if (useInboxStore.getState().items.some((saved) => saved.id === item.id)) return false
  useInboxStore.setState((state) => ({ items: [item, ...state.items] }))
  return true
}

// 알림함에서 누르면 읽음 표시하고 서버에도 저장. 실패해도 화면은 읽음으로
export function readInboxItem(id: string) {
  useInboxStore.getState().markRead(id)
  sendRead(id)
}

// 전체 읽음. 일괄 API가 없어 안 읽은 알림마다 읽음 처리. 실패해도 화면은 읽음으로
export function readAllInbox() {
  const unread = useInboxStore.getState().items.filter((item) => !item.readAt)
  if (unread.length === 0) return
  useInboxStore.getState().markAllRead()
  for (const item of unread) sendRead(item.id)
}
