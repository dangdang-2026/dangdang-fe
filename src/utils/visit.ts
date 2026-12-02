import { ROUTES } from '@/constants/routes'
import { diffInDays, formatMonthDay } from '@/utils/date'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

export type VisitStatus =
  { kind: 'unknown' } | { kind: 'today'; at: Date } | { kind: 'upcoming'; at: Date; dDay: number }

// 다음 진료 상태. 날짜가 지났으면 모름과 같게 다시 묻기
export function getVisitStatus(nextVisitAt: string | null, now: Date): VisitStatus {
  if (!nextVisitAt) return { kind: 'unknown' }
  const at = new Date(nextVisitAt)
  const dDay = diffInDays(now, at)
  if (dDay < 0) return { kind: 'unknown' }
  if (dDay === 0) return { kind: 'today', at }
  return { kind: 'upcoming', at, dDay }
}

// 홈 진료 카드: 진료 전날·당일·다음 날만
export type HomeVisitCard = { kind: 'tomorrow' | 'today' | 'yesterday'; at: Date }

export function getHomeVisitCard(nextVisitAt: string | null, now: Date): HomeVisitCard | null {
  if (!nextVisitAt) return null
  const at = new Date(nextVisitAt)
  const dDay = diffInDays(now, at)
  if (dDay === 1) return { kind: 'tomorrow', at }
  if (dDay === 0) return { kind: 'today', at }
  if (dDay === -1) return { kind: 'yesterday', at }
  return null
}

// 홈 헤더용. 예: 진료 D-5 / 오늘 진료 / 어제 진료
export function formatVisitDay(nextVisitAt: string | null, now: Date) {
  if (!nextVisitAt) return null
  const dDay = diffInDays(now, new Date(nextVisitAt))
  if (dDay > 0) return `진료 D-${dDay}`
  if (dDay === 0) return '오늘 진료'
  if (dDay === -1) return '어제 진료'
  return null
}

// 진료 다녀온 뒤: 당일 진료 시각이 지났거나 다음 날
export function getVisitedDay(nextVisitAt: string | null, now: Date) {
  if (!nextVisitAt) return null
  const at = new Date(nextVisitAt)
  const dDay = diffInDays(now, at)
  if (dDay === 0 && now >= at) return 'today'
  if (dDay === -1) return 'yesterday'
  return null
}

// 진료 메모 줄 머리. 예: 11월 4일 (화) 진료 / 날짜 미정 진료
// visitDate는 서버가 주는 한국 날짜 yyyy-MM-dd(미정이면 null). 로컬 날짜로 읽어 요일 어긋남 방지
export function formatVisitNoteDay(visitDate: string | null) {
  if (!visitDate) return '날짜 미정 진료'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(visitDate)
  const at = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(visitDate)
  return `${formatMonthDay(at)} (${WEEKDAYS[at.getDay()]}) 진료`
}

// 진료 메모 한 개 보기 주소
export const visitNotePath = (visitId: string, noteId: string) =>
  ROUTES.VISIT_NOTE_DETAIL.replace(':visitId', visitId).replace(':noteId', noteId)
