import { MEAL_LABEL } from '@/constants/glucose'
import type { Criteria } from '@/types/criteria'
import type { Food, GlucoseRecord, Meal, MyFood, Nutrition, Portion } from '@/types/glucose'
import { getCriteriaAt } from '@/utils/criteria'

const PORTION_AMOUNT: Record<Portion, string> = {
  half: '반',
  one: '1',
  'one-half': '1.5',
}

// 예: 반 공기 / 1공기 / 1.5공기
export function formatPortion(portion: Portion, unit: string) {
  return portion === 'half' ? `반 ${unit}` : `${PORTION_AMOUNT[portion]}${unit}`
}

const PORTION_FACTOR: Record<Portion, number> = {
  half: 0.5,
  one: 1,
  'one-half': 1.5,
}

// 1인분 대비 배수. 양이 없으면(반찬) 1인분
export function getPortionFactor(portion?: Portion) {
  return portion ? PORTION_FACTOR[portion] : 1
}

// 그램을 1인분 대비 배수로. 소수 둘째 자리까지
export function gramsToServings(grams: number, servingGrams: number) {
  return Math.round((grams / servingGrams) * 100) / 100
}

// 인분 수에 가장 가까운 양 칩. 예: 1.3인분 → 1공기
export function toNearestPortion(servings: number): Portion {
  if (servings <= 0.75) return 'half'
  return servings >= 1.25 ? 'one-half' : 'one'
}

// 1인분 값에 고른 양을 곱함. 그램으로 적었으면 그 무게 기준
export function scaleNutrition(nutrition: Nutrition, portion?: Portion, grams?: number) {
  const factor = grams ? grams / nutrition.grams : getPortionFactor(portion)
  return {
    kcal: Math.round(nutrition.kcal * factor),
    carbs: Math.round(nutrition.carbs * factor),
    sugar: Math.round(nutrition.sugar * factor),
    protein: Math.round(nutrition.protein * factor),
    fat: Math.round(nutrition.fat * factor),
  }
}

// 영양 참고값을 볼 음식 하나
export type NutritionItem = {
  food: Food | MyFood
  // 주식이면 고른 양, 반찬이면 없음(1인분)
  portion?: Portion
  // 주식을 그램으로 적었으면 그 무게
  grams?: number
}

// 예: 1공기 / 1접시 / 315 g
export function formatNutritionBasis({ food, portion, grams }: NutritionItem) {
  return grams ? `${grams} g` : formatPortion(portion ?? 'one', food.unit)
}

// 같은 이름이면 상점 상품을 먼저(내 음식과 이름이 겹쳐도 상품으로 저장 · 후기에 모이게)
export function findFood(name: string, foods: Food[]) {
  return (
    foods.find((food) => food.name === name && food.productId) ??
    foods.find((food) => food.name === name)
  )
}

// 고른 음식 중 처음 나오는 주식
export function findStaple(names: string[], foods: Food[]) {
  return names.map((name) => findFood(name, foods)).find((food) => food?.staple)
}

// 예: 현미밥 1공기, 계란말이, 된장국(주식을 맨 앞에, 주식에만 양 표시)
export function formatMealContent(meal: Meal, foods: Food[]) {
  if (!meal.foods?.length) return ''
  const staple = findStaple(meal.foods, foods)
  if (!staple) return meal.foods.join(', ')
  const others = meal.foods.filter((name) => name !== staple.name)
  const main = meal.stapleGrams
    ? `${staple.name} ${meal.stapleGrams}g`
    : meal.portion
      ? `${staple.name} ${formatPortion(meal.portion, staple.unit)}`
      : staple.name
  return [main, ...others].join(', ')
}

// 저장 버튼 라벨. 예: 김치볶음밥 1공기로 저장 / 김치볶음밥 1공기 외 2가지 저장. 고른 게 없으면 null
export function formatSaveLabel(names: string[], foods: Food[], portion?: Portion, grams?: number) {
  if (names.length === 0) return null
  const staple = findStaple(names, foods)
  const rep = staple?.name ?? names[0]
  const amount = staple ? (grams ? `${grams}g` : formatPortion(portion ?? 'one', staple.unit)) : ''
  const base = amount ? `${rep} ${amount}` : rep
  const extra = names.length - 1
  return extra > 0 ? `${base} 외 ${extra}가지 저장` : `${base}로 저장`
}

// 목록 한 줄. 예: 점심 · 김치볶음밥 1공기, 내용 없으면 점심 식사
export function formatMealLabel(meal: Meal, foods: Food[]) {
  const content = formatMealContent(meal, foods)
  return content ? `${MEAL_LABEL[meal.type]} · ${content}` : `${MEAL_LABEL[meal.type]} 식사`
}

// 이름에 이 글자가 있으면 주식으로 봄. 서버에 주식 칸(isStaple)이 없을 때만 씀
const STAPLE_KEYWORDS = /밥|면|국수|빵|떡|죽/

export function looksLikeStaple(name: string) {
  return STAPLE_KEYWORDS.test(name)
}

// 받침 있으면 을, 없으면 를
export function withObjectParticle(word: string) {
  // 315g는 그램으로 읽어 받침 있음
  if (/\dg$/.test(word)) return `${word}을`
  const code = word.charCodeAt(word.length - 1) - 0xac00
  if (code < 0 || code > 11171) return `${word}를`
  return `${word}${code % 28 ? '을' : '를'}`
}

// 받침 있으면 으로, 없거나 ㄹ받침이면 로
export function getDirectionParticle(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  if (code < 0 || code > 11171) return '로'
  const final = code % 28
  return final && final !== 8 ? '으로' : '로'
}

// 저장 토스트. 예: 점심에 김치볶음밥 1공기를 적었어요
export function formatMealSavedMessage(meal: Meal, foods: Food[]) {
  return `${MEAL_LABEL[meal.type]}에 ${withObjectParticle(formatMealContent(meal, foods))} 적었어요`
}

// 최근 먹은 음식(최신순, 중복 제외)
export function getRecentFoods(meals: Meal[], limit: number) {
  const names: string[] = []
  for (const meal of [...meals].reverse()) {
    for (const name of meal.foods ?? []) {
      if (!names.includes(name)) names.push(name)
    }
  }
  return names.slice(0, limit)
}

// 같은 음식을 먹은 끼니 하나. 식후 수치를 안 쟀으면 record 없음
export type FoodHistoryEntry = {
  meal: Meal
  record?: GlucoseRecord
  // 그때 기준의 식후 측정 시점
  postMealHours: number | null
}

// 같은 메뉴 지난 기록(최신순). 날짜·양·식후 수치만, 평가 없음
export function getFoodHistory(
  name: string,
  meals: Meal[],
  records: GlucoseRecord[],
  versions: Criteria[],
  excludeMealId?: string,
): FoodHistoryEntry[] {
  return meals
    .filter((meal) => meal.id !== excludeMealId && meal.foods?.includes(name))
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .map((meal) => ({
      meal,
      record: records.find((record) => record.slot === 'post-meal' && record.mealId === meal.id),
      postMealHours: getCriteriaAt(versions, new Date(meal.startedAt)).postMealHours,
    }))
}
