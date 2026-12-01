import { apiClient, type BaseResponse } from '@/api/axios'
import type { MealItemSummary } from '@/api/mealItems'
import type { Meal, MealType } from '@/types/glucose'

// 백엔드 MealSlot. 간식(SNACK)은 프론트 끼니에 없음
export type ServerMealSlot = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK'

// 백엔드 MealResponse
export type MealResponse = {
  mealId: number
  mealSlot: ServerMealSlot
  startedAt: string
  startedOffline: boolean
  note: string | null
  items: MealItemSummary[]
  // 이번 끼니 식후 측정을 건너뛴 시각. 안 건너뛰었으면 null
  measureSkippedAt?: string | null
  createdAt: string
  updatedAt: string
}

const MEAL_SLOT: Record<MealType, ServerMealSlot> = {
  breakfast: 'BREAKFAST',
  lunch: 'LUNCH',
  dinner: 'DINNER',
  snack: 'SNACK',
}

const MEAL_FROM_SLOT: Partial<Record<ServerMealSlot, MealType>> = {
  BREAKFAST: 'breakfast',
  LUNCH: 'lunch',
  DINNER: 'dinner',
}

// 서버 식사의 화면 칸 + 먹은 음식 항목(응답에 있을 때만)
// skipped는 서버가 건너뛴 시각을 줬을 때만 true(기기에서 건너뛴 걸 지우지 않게)
export type ServerMeal = Pick<Meal, 'id' | 'type' | 'startedAt' | 'updatedAt'> & {
  items?: MealItemSummary[]
  skipped?: true
}

// 서버 식사 → 화면 식사의 서버 칸. 간식은 null
export function fromServerMeal(item: {
  mealId: number
  mealSlot: ServerMealSlot
  startedAt: string
  items?: MealItemSummary[]
  measureSkippedAt?: string | null
  updatedAt?: string
}): ServerMeal | null {
  const type = MEAL_FROM_SLOT[item.mealSlot]
  if (!type) return null
  return {
    id: String(item.mealId),
    type,
    startedAt: item.startedAt,
    updatedAt: item.updatedAt,
    items: item.items,
    ...(item.measureSkippedAt ? { skipped: true as const } : {}),
  }
}

// 식사 시작 등록. 서버가 병원 기준 시간 뒤 측정 알림을 예약함. 늦게 보내는 건 offline
export async function createMeal(type: MealType, startedAt: Date, offline = false) {
  const { data } = await apiClient.post<BaseResponse<MealResponse>>('/meals', {
    mealSlot: MEAL_SLOT[type],
    startedAt: startedAt.toISOString(),
    startedOffline: offline,
  })
  if (!data.data) throw new Error('식사 등록 응답이 비어 있음')
  return {
    id: String(data.data.mealId),
    startedAt: data.data.startedAt,
    updatedAt: data.data.updatedAt,
  }
}

// 식사 하나. 항목을 맞추기 전에 서버 항목 · 수정 시각을 새로 받음. 없거나 지운 식사면 MEAL_40401
export async function getMeal(mealId: string) {
  const { data } = await apiClient.get<BaseResponse<MealResponse>>(`/meals/${mealId}`)
  if (!data.data) throw new Error('식사 조회 응답이 비어 있음')
  return data.data
}

// 식사 시작 시각 고치기. 서버가 식후 알림도 새 시각으로 다시 잡음
// expectedUpdatedAt: 화면 열 때 받은 updatedAt. 그사이 다른 곳에서 고쳤으면 409 MEAL_40901
export async function updateMealStart(mealId: string, startedAt: Date, expectedUpdatedAt?: string) {
  const { data } = await apiClient.patch<BaseResponse<MealResponse>>(`/meals/${mealId}`, {
    startedAt: startedAt.toISOString(),
    expectedUpdatedAt,
  })
  // 갱신된 updatedAt. 다음 수정의 expectedUpdatedAt으로 씀(연속 수정 때 잘못된 409 방지)
  return data.data?.updatedAt
}

// 식사 기록 지우기. 서버가 그 끼니의 식후 알림도 취소함
export async function deleteMeal(mealId: string) {
  await apiClient.delete(`/meals/${mealId}`)
}

// 지운 식사 5분 안 되돌리기. 지난 시간이면 409 MEAL_40904. 서버가 식후 알림도 다시 검
export async function restoreMeal(mealId: string) {
  const { data } = await apiClient.post<BaseResponse<MealResponse>>(`/meals/${mealId}/restore`)
  if (!data.data) throw new Error('식사 되돌리기 응답이 비어 있음')
  return fromServerMeal(data.data)
}

// 이번 끼니 식후 측정 건너뛰기. 서버가 알림을 끝내고 놓친 측정으로 셈. 이미 식후 혈당을 쟀으면 409 MEAL_40905
export async function skipMealMeasure(mealId: string) {
  await apiClient.post(`/meals/${mealId}/measure-skip`)
}
