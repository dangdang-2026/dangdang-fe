import type { MealType, MeterLimit } from '@/types/glucose'

export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: '아침',
  lunch: '점심',
  dinner: '저녁',
  snack: '간식',
}

// 측정하는 끼니 순환(간식 제외)
export const MEAL_ORDER: Exclude<MealType, 'snack'>[] = ['breakfast', 'lunch', 'dinner']

// 입력 가능한 혈당 범위(mg/dL)
export const GLUCOSE_MIN = 20
export const GLUCOSE_MAX = 600
export const GLUCOSE_MAX_DIGITS = 4

const MINUTE = 60 * 1000

// 예정 시각 후 30분까지는 "측정할 시간", 이후는 "시간 지남"
export const MEASURE_WINDOW_MS = 30 * MINUTE
// 예정 시각 3시간 뒤엔 기다리는 측정에서 제외
export const PENDING_EXPIRE_MS = 3 * 60 * MINUTE
// 저장 후 30분간 "저장 직후" 카드 유지
export const JUST_SAVED_MS = 30 * MINUTE
// 이 시각부터 놓친 식후 측정은 "하루 정리"로 나중에 채우기 안내
export const DAY_END_HOUR = 21
// 이 시각까지 저녁을 시작 안 했으면 거른 것으로 보고 하루 정리
export const DINNER_SKIP_HOUR = 22
// 아침 시간대(10시)가 지나도 이 시각 전이면 늦은 아침인지 물어봄
export const LATE_BREAKFAST_END_HOUR = 11
// 예정 시각과 15분 이내면 제시간(서버 ON_TIME 판정과 같게)
export const ON_TIME_MS = 15 * MINUTE
// 이 값 미만이면 목표와 상관없이 낮음 안내(G-05)
export const GLUCOSE_LOW = 70

// 혈당계 HI · LO의 「지금 먼저 할 일」. HI는 피그마 그대로, LO는 피그마에 없어 저혈당 안내와 같은 말로
export const METER_MESSAGE: Record<MeterLimit, string> = {
  HI: 'HI는 혈당계로 잴 수 없을 만큼\n높다는 뜻이에요.\n지금 병원에 전화해 주세요.',
  LO: 'LO는 혈당계로 잴 수 없을 만큼\n낮다는 뜻이에요.\n병원에서 들은 저혈당 대처를 먼저 하고\n병원에 전화해 주세요.',
}
