import iconCatBirth from '@/assets/icons/community/cat-birth.svg'
import iconCatBirthActive from '@/assets/icons/community/cat-birth-active.svg'
import iconCatDiet from '@/assets/icons/community/cat-diet.svg'
import iconCatDietActive from '@/assets/icons/community/cat-diet-active.svg'
import iconCatMeasure from '@/assets/icons/community/cat-measure.svg'
import iconCatMeasureActive from '@/assets/icons/community/cat-measure-active.svg'
import iconCatMind from '@/assets/icons/community/cat-mind.svg'
import iconCatMindActive from '@/assets/icons/community/cat-mind-active.svg'
import iconCatVisit from '@/assets/icons/community/cat-visit.svg'
import iconCatVisitActive from '@/assets/icons/community/cat-visit-active.svg'
import type { BoardKey } from '@/types/community'

export const BOARD_ORDER: BoardKey[] = [
  'diet',
  'measure',
  'visit',
  'mind',
  'birth',
  'free',
  'question',
]

export const BOARD_LABEL: Record<BoardKey, string> = {
  diet: '식단',
  measure: '측정·알림',
  visit: '진료 후기',
  mind: '마음',
  birth: '출산·산후',
  free: '자유',
  question: '질문',
}

// 카테고리 줄 · 펼침에 보이는 게시판. 자유 · 질문은 예전 글 주소로만
export const BOARD_TABS: BoardKey[] = ['diet', 'measure', 'visit', 'mind', 'birth']

// 메인 카테고리 줄 아이콘(비활성 회색). 없는 게시판은 탭·펼침에서만 보임
export const BOARD_ICON: Partial<Record<BoardKey, string>> = {
  diet: iconCatDiet,
  measure: iconCatMeasure,
  visit: iconCatVisit,
  mind: iconCatMind,
  birth: iconCatBirth,
}

// 활성(고른) 게시판 아이콘(주황)
export const BOARD_ICON_ACTIVE: Partial<Record<BoardKey, string>> = {
  diet: iconCatDietActive,
  measure: iconCatMeasureActive,
  visit: iconCatVisitActive,
  mind: iconCatMindActive,
  birth: iconCatBirthActive,
}

// 식단 · 진료 후기는 비교로 번지지 않게 최신순만(서버도 인기순을 막음)
export const LATEST_ONLY_BOARDS: BoardKey[] = ['diet', 'visit']

// 조회수가 이만큼 넘으면 인기 칩
export const POPULAR_VIEWS = 1000

export const MY_AUTHOR_ID = 'me'

// 투표 항목 수. 최소 2개, 최대 5개
export const POLL_MIN_OPTIONS = 2
export const POLL_MAX_OPTIONS = 5

// 서버가 익명 글쓴이에 붙이는 이름
export const ANONYMOUS_NICKNAME = '익명 산모'
