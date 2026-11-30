import avatar1 from '@/assets/icons/community/avatar-1.svg'
import avatar2 from '@/assets/icons/community/avatar-2.svg'
import avatar3 from '@/assets/icons/community/avatar-3.svg'
import avatar4 from '@/assets/icons/community/avatar-4.svg'
import avatar5 from '@/assets/icons/community/avatar-5.svg'
import avatar6 from '@/assets/icons/community/avatar-6.svg'
import { POPULAR_VIEWS } from '@/constants/community'
import type { Author, Post, PostSort } from '@/types/community'
import { diffInDays } from '@/utils/date'

// 당당이 표정 6개(디자인 시스템 col2)
const COMMUNITY_AVATARS = [avatar1, avatar2, avatar3, avatar4, avatar5, avatar6]

// 작성자 id로 표정 하나 고름. 서버가 사진을 안 줘서 id로 정함. 같은 사람은 늘 같은 표정
export function authorAvatar(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return COMMUNITY_AVATARS[hash % COMMUNITY_AVATARS.length]
}

// 예: 방금 전 / 10분 전 / 2시간 전 / 어제 / 3일 전 / 10/14
export function formatRelativeTime(iso: string, now: Date) {
  const at = new Date(iso)
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000)
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  const days = diffInDays(at, now)
  if (days === 0) return `${Math.floor(minutes / 60)}시간 전`
  if (days === 1) return '어제'
  if (days < 7) return `${days}일 전`
  return `${at.getMonth() + 1}/${at.getDate()}`
}

// 예: 임신 27주 · 산후 3개월. 서버 배지 글이 있으면 그대로, 없으면 주수로
export const formatAuthorWeek = (author: Author) =>
  author.badge ?? (author.pregnancyWeek ? `임신 ${author.pregnancyWeek}주` : null)

export const formatCount = (count: number) => count.toLocaleString('ko-KR')

export const isPopular = (post: Post) => post.views >= POPULAR_VIEWS

// 베스트 댓글로 칠 최소 공감 수
const BEST_MIN_LIKES = 10

// 베스트 댓글. 서버가 고른 게 있으면 그것, 서버 값이 없으면 공감이 가장 많은 원 댓글(가린 댓글 · 답글 빼고)
export function getBestComment(post: Post) {
  if (post.comments.some((item) => item.best !== undefined)) {
    return post.comments.find((item) => item.best && !item.hidden) ?? null
  }
  const candidates = post.comments.filter((item) => !item.hidden && !item.parentId)
  if (candidates.length === 0) return null
  const best = candidates.reduce((top, item) => (item.likes > top.likes ? item : top))
  return best.likes >= BEST_MIN_LIKES ? best : null
}

export function sortPosts(posts: Post[], sort: PostSort) {
  return [...posts].sort((a, b) =>
    sort === 'popular' ? b.views - a.views : b.createdAt.localeCompare(a.createdAt),
  )
}

export type ActivityType = 'posts' | 'comments' | 'liked'

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  posts: '내가 쓴 글',
  comments: '내가 쓴 댓글',
  liked: '공감한 글',
}

export const isActivityType = (value: string | null): value is ActivityType =>
  value !== null && value in ACTIVITY_LABEL

// 검색어 부분만 강조하려고 자름. 예: 식후 1시간 [알림], 밖에...
export function splitHighlight(text: string, query: string) {
  const words = query.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [{ text, match: false }]
  const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text
    .split(new RegExp(`(${escaped.join('|')})`, 'gi'))
    .filter(Boolean)
    .map((part) => ({
      text: part,
      match: words.some((word) => word.toLowerCase() === part.toLowerCase()),
    }))
}

// 약·용량처럼 병원에 물어야 할 검색어
export const isMedicalQuery = (query: string) => /약|용량|인슐린|처방|진단|주사|단위/.test(query)

export type PopularPeriod = 'realtime' | 'week' | 'month'

// 인기 게시판 기간. 실시간은 하루
export const POPULAR_PERIOD: Record<PopularPeriod, { label: string; days: number }> = {
  realtime: { label: '실시간', days: 1 },
  week: { label: '이번 주', days: 7 },
  month: { label: '이번 달', days: 30 },
}

// 가려진 글 · 댓글 사유(서버 ReportReason) → 안내 문구. 모르는 사유는 기본 문구로
const HIDDEN_REASON_TEXT: Record<string, string> = {
  MEDICAL_ADVICE: '약 이름·용량을 권하는 내용이 있었어요.\n약은 꼭 병원에 물어봐 주세요.',
  NUMBER_COMPARE:
    '혈당 수치를 비교하거나 순위를 매기는 내용이 있었어요.\n수치는 사람마다 기준이 달라요.',
  AD_SALES: '광고·판매·후원을 요청하는 내용이 있었어요.',
  PRIVACY: '개인정보가 드러나는 내용이 있었어요.',
  ABUSE: '비방·혐오·성적인 내용이 있었어요.',
  MISINFO: '잘못된 건강 정보가 있었어요.\n건강 정보는 병원에 확인해 주세요.',
  ETC: '운영정책에 맞지 않는 내용이 있었어요.',
}

export const hiddenReasonText = (reason: string | undefined) =>
  (reason && HIDDEN_REASON_TEXT[reason]) || HIDDEN_REASON_TEXT.ETC
