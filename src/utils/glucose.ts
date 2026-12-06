import {
  DAY_END_HOUR,
  DINNER_SKIP_HOUR,
  GLUCOSE_MAX,
  GLUCOSE_MIN,
  JUST_SAVED_MS,
  LATE_BREAKFAST_END_HOUR,
  MEAL_LABEL,
  MEAL_ORDER,
  MEASURE_WINDOW_MS,
  ON_TIME_MS,
  PENDING_EXPIRE_MS,
} from '@/constants/glucose'
import type {
  GlucoseRecord,
  Meal,
  MealType,
  MeasureSlot,
  MeasureTarget,
  TargetComparison,
} from '@/types/glucose'
import type { MeasureSlotKey } from '@/types/criteria'
import { formatDuration, MEASURE_SLOT_ORDER } from '@/utils/criteria'
import { addDays, isSameDay, startOfDay } from '@/utils/date'

const HOUR = 60 * 60 * 1000
// 이 시각 전 자기 전 혈당은 전날 밤 것으로 봄(자정 넘어 자는 경우)
const LATE_NIGHT_HOUR = 4

export type Targets = {
  fasting: number | null
  postMeal: number | null
}

// 10시 전 아침, 16시 전 점심, 이후 저녁
export function getMealTypeByHour(now: Date): Exclude<MealType, 'snack'> {
  const hour = now.getHours()
  if (hour < 10) return 'breakfast'
  if (hour < 16) return 'lunch'
  return 'dinner'
}

// 고른 시각이 그 끼니 시간대가 아니면 안내 문구, 맞거나 간식이면 null. 막지 않고 경고만
export function mealTimeWarning(type: MealType, at: Date): string | null {
  if (type === 'snack' || getMealTypeByHour(at) === type) return null
  return `고른 시각이 ${MEAL_LABEL[type]} 시간대가 아니에요`
}

// 아침 시간대 직후(10~11시)인데 오늘 아침을 아직 시작 안 했는지. 점심 대신 아침인지 물어봄
export function isLateBreakfast(meals: Meal[], now: Date) {
  if (getMealTypeByHour(now) !== 'lunch' || now.getHours() >= LATE_BREAKFAST_END_HOUR) return false
  return !meals.some(
    (meal) => meal.type === 'breakfast' && isSameDay(new Date(meal.startedAt), now),
  )
}

// 늦은 밤까지 저녁을 시작 안 했으면 거른 것으로 봄
function isDinnerSkipped(now: Date) {
  return now.getHours() >= DINNER_SKIP_HOUR
}

// 시작 시각 최근순. 지난 식사를 나중에 적으면 배열 끝에 붙어 순서가 어긋나서
const byLatestStart = (meals: Meal[]) =>
  [...meals].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

// 지금 시간대 이후로 오늘 아직 시작 안 한 끼니가 남았는지
function hasUnstartedMeal(meals: Meal[], now: Date) {
  const startedToday = meals
    .filter((meal) => isSameDay(new Date(meal.startedAt), now))
    .map((meal) => meal.type)
  const fromIndex = MEAL_ORDER.indexOf(getMealTypeByHour(now))
  return MEAL_ORDER.slice(fromIndex).some((type) => !startedToday.includes(type))
}

// 지금 시간대 이후 끼니 중 오늘 아직 시작 안 한 첫 끼니. 남은 끼니가 없으면 저녁으로
export function getNextMealType(meals: Meal[], now: Date): MealType {
  const startedToday = meals
    .filter((meal) => isSameDay(new Date(meal.startedAt), now))
    .map((meal) => meal.type)
  const fromIndex = MEAL_ORDER.indexOf(getMealTypeByHour(now))
  const next = MEAL_ORDER.slice(fromIndex).find((type) => !startedToday.includes(type))
  return next ?? 'dinner'
}

export function getSlotLabel(
  slot: MeasureSlot,
  mealType: MealType | undefined,
  hours: number | null,
) {
  if (slot === 'fasting') return '공복'
  if (slot === 'bedtime') return '자기 전'
  const meal = mealType ? `${MEAL_LABEL[mealType]} ` : ''
  return hours ? `${meal}식후 ${formatDuration(hours)}` : `${meal}식후`
}

export function getDueAt(meal: Meal, hours: number) {
  return new Date(new Date(meal.startedAt).getTime() + hours * HOUR)
}

// 병원 기준에서 이 끼니 식후를 재는지. 비워 뒀으면(아직 모름) 시작한 끼니는 다 잼
export const measuresAfter = (type: MealType, slots: MeasureSlotKey[]) =>
  // 간식은 식후 측정을 하지 않음
  type !== 'snack' && (slots.length === 0 || slots.includes(type))

// 식후 측정을 기다리는 끼니(건너뜀·기록함·만료 · 병원 기준에 없는 끼니 제외)
export function getPendingMeal(
  meals: Meal[],
  records: GlucoseRecord[],
  hours: number | null,
  now: Date,
  slots: MeasureSlotKey[] = MEASURE_SLOT_ORDER,
) {
  if (!hours) return null
  // 간식처럼 측정 안 하는 끼니는 건너뛰고, 측정 대상 중 가장 최근 끼니
  const meal = byLatestStart(meals).find((item) => measuresAfter(item.type, slots))
  if (!meal || meal.skipped) return null
  if (records.some((record) => record.mealId === meal.id)) return null

  const dueAt = getDueAt(meal, hours)
  if (now.getTime() - dueAt.getTime() > PENDING_EXPIRE_MS) return null
  return { meal, dueAt }
}

// 측정 시점을 모를 때 식사 중인 끼니. 혈당을 적거나 3시간 지나면 끝
export function getOpenMeal(
  meals: Meal[],
  records: GlucoseRecord[],
  now: Date,
  slots: MeasureSlotKey[] = MEASURE_SLOT_ORDER,
) {
  // 간식처럼 측정 안 하는 끼니는 건너뛰고, 측정 대상 중 가장 최근 끼니
  const meal = byLatestStart(meals).find((item) => measuresAfter(item.type, slots))
  if (!meal || meal.skipped) return null
  if (records.some((record) => record.mealId === meal.id)) return null
  if (now.getTime() - new Date(meal.startedAt).getTime() > PENDING_EXPIRE_MS) return null
  return meal
}

// 병원 기준에 없는 끼니를 먹는 중. 혈당을 적거나 3시간 지나면 끝
function getFreeMeal(meals: Meal[], records: GlucoseRecord[], now: Date, slots: MeasureSlotKey[]) {
  // 간식은 히어로를 바꾸지 않는 side-log라 제외하고, 그 전 끼니로
  const meal = byLatestStart(meals).find((item) => item.type !== 'snack')
  if (!meal || meal.skipped || measuresAfter(meal.type, slots)) return null
  const startedAt = new Date(meal.startedAt)
  if (now.getTime() - startedAt.getTime() > PENDING_EXPIRE_MS) return null
  // 끼니 연결 없이 적은 혈당도 식사 뒤면 적은 것으로 봄
  const recorded = records.some(
    (record) => record.mealId === meal.id || new Date(record.measuredAt) >= startedAt,
  )
  return recorded ? null : meal
}

// 입력 시트를 열 때 측정 시점 결정
export function getMeasureTarget(
  meals: Meal[],
  records: GlucoseRecord[],
  hours: number | null,
  now: Date,
  slots: MeasureSlotKey[] = MEASURE_SLOT_ORDER,
): MeasureTarget {
  const pending = getPendingMeal(meals, records, hours, now, slots)
  const openMeal = hours ? null : getOpenMeal(meals, records, now, slots)
  if (openMeal) return { slot: 'post-meal', mealId: openMeal.id, mealType: openMeal.type }
  if (pending) {
    return {
      slot: 'post-meal',
      mealId: pending.meal.id,
      mealType: pending.meal.type,
      dueAt: pending.dueAt.toISOString(),
    }
  }

  // 새벽엔 전날 자기 전을 아직 안 쟀으면 자기 전으로
  if (now.getHours() < LATE_NIGHT_HOUR && slots.includes('bedtime')) {
    const yesterday = addDays(startOfDay(now), -1)
    const bedtimeDone = records.some(
      (record) => record.slot === 'bedtime' && isRecordOfDay(record, meals, yesterday),
    )
    if (!bedtimeDone) return { slot: 'bedtime' }
  }

  const measuredToday = records.filter((record) => isRecordOfDay(record, meals, now)).map(toSlotKey)
  // 공복 · 자기 전은 병원 기준에 있을 때만
  const guess: MeasureSlotKey =
    slots.includes('fasting') && !measuredToday.includes('fasting') && now.getHours() < 11
      ? 'fasting'
      : slots.includes('bedtime') && now.getHours() >= 21
        ? 'bedtime'
        : getSlotMealType(now, slots)
  // 오늘 그 뒤 시점까지 이미 쟀으면 다음에 잴 시점으로
  const lastIndex = Math.max(-1, ...measuredToday.map((key) => MEASURE_SLOT_ORDER.indexOf(key)))
  const next =
    MEASURE_SLOT_ORDER.indexOf(guess) <= lastIndex
      ? MEASURE_SLOT_ORDER.slice(lastIndex + 1).find((key) => slots.includes(key))
      : undefined
  return toMeasureTarget(next ?? guess)
}

// 그날 기록인지. 식후 혈당은 식사한 날, 새벽 자기 전은 전날 기준(자정 넘어 잰 기록이 다음 날로 세지지 않게)
function isRecordOfDay(record: GlucoseRecord, meals: Meal[], day: Date) {
  const measuredAt = new Date(record.measuredAt)
  if (record.slot === 'bedtime' && measuredAt.getHours() < LATE_NIGHT_HOUR) {
    return isSameDay(addDays(measuredAt, -1), day)
  }
  const meal =
    record.slot === 'post-meal' && record.mealId
      ? meals.find((item) => item.id === record.mealId)
      : undefined
  return isSameDay(new Date(meal ? meal.startedAt : record.measuredAt), day)
}

// 기록의 측정 시점 칸. 끼니를 모르는 식후는 점심으로
function toSlotKey(record: GlucoseRecord): MeasureSlotKey {
  // 혈당은 간식을 안 재서 snack일 일은 없지만, 타입상 점심으로 폴백
  if (record.slot === 'post-meal')
    return record.mealType && record.mealType !== 'snack' ? record.mealType : 'lunch'
  return record.slot
}

function toMeasureTarget(key: MeasureSlotKey): MeasureTarget {
  if (key === 'fasting' || key === 'bedtime') return { slot: key }
  return { slot: 'post-meal', mealType: key }
}

// 아직 시작 안 한 뒤 끼니의 식후인지. 지금 시간대보다 뒤 끼니인데 오늘 식사 시작이 없으면
export function isFutureMeal(meals: Meal[], mealType: MealType, now: Date) {
  // 간식은 측정 끼니가 아니라 '뒤 끼니 식후' 대상이 아님
  if (mealType === 'snack') return false
  if (MEAL_ORDER.indexOf(mealType) <= MEAL_ORDER.indexOf(getMealTypeByHour(now))) return false
  return !meals.some((meal) => meal.type === mealType && isSameDay(new Date(meal.startedAt), now))
}

// 지금 시간대 끼니. 병원 기준에 없으면 그 앞(없으면 처음) 기준 끼니로
function getSlotMealType(now: Date, slots: MeasureSlotKey[]): Exclude<MealType, 'snack'> {
  const byHour = getMealTypeByHour(now)
  const measured = MEAL_ORDER.filter((type) => measuresAfter(type, slots))
  if (measured.length === 0 || measured.includes(byHour)) return byHour
  const before = measured.filter((type) => MEAL_ORDER.indexOf(type) < MEAL_ORDER.indexOf(byHour))
  return before.at(-1) ?? measured[0]
}

// 지난 날 나중에 채우기: 그날 공복이 없으면 공복부터
export function getBackfillTarget(records: GlucoseRecord[], at: Date): MeasureTarget {
  const hasFasting = records.some(
    (record) => record.slot === 'fasting' && isSameDay(new Date(record.measuredAt), at),
  )
  if (!hasFasting) return { slot: 'fasting' }
  return { slot: 'post-meal', mealType: getMealTypeByHour(at) }
}

// 식후 측정 예정 시각보다 늦게 잰 분. 제시간이면 0
// 서버가 재야 할 시각을 판정했으면(timing) 그 값으로, 못 받은 기록만 기기 기준으로 계산
export function getLateMinutes(record: GlucoseRecord, meals: Meal[], hours: number | null) {
  if (record.timing !== undefined) {
    if (record.timing !== 'LATE' || !record.expectedAt) return 0
    return Math.round(
      (new Date(record.measuredAt).getTime() - new Date(record.expectedAt).getTime()) / 60000,
    )
  }
  const meal = meals.find((item) => item.id === record.mealId)
  if (!meal || !hours) return 0
  const diff = new Date(record.measuredAt).getTime() - getDueAt(meal, hours).getTime()
  return diff > ON_TIME_MS ? Math.round(diff / 60000) : 0
}

// 화면에 보일 혈당. 혈당계 HI · LO면 숫자 대신 그 글자
export function formatGlucose(record: Pick<GlucoseRecord, 'value' | 'meterLimit'>) {
  return record.meterLimit ?? String(record.value)
}

export function isValidGlucose(value: number) {
  return value >= GLUCOSE_MIN && value <= GLUCOSE_MAX
}

export function getTarget(slot: MeasureSlot, targets: Targets, hours: number | null) {
  if (slot === 'fasting') return targets.fasting
  // 식후 측정 시점을 모르면 목표 비교 끔(R1)
  if (slot === 'post-meal' && hours) return targets.postMeal
  return null
}

// 목표보다 높은지. 서버 판정(aboveTarget)이 있으면 그 값, 서버가 목표 없음(null)이면 false, 못 받았으면 기준으로 계산
export function isAboveTarget(record: GlucoseRecord, goal: number | null) {
  if (record.aboveTarget !== undefined) return record.aboveTarget === true
  return compareToTarget(record.value, goal) === 'high'
}

export function compareToTarget(value: number, target: number | null): TargetComparison {
  if (!isValidGlucose(value)) return 'invalid'
  if (target === null) return 'off'
  return value < target ? 'in-range' : 'high'
}

export type HeroState =
  | { kind: 'first-day' }
  | { kind: 'day-end'; meal: Meal; dueAt: Date }
  | { kind: 'before-meal'; nextMeal: MealType; lastRecord?: GlucoseRecord }
  | { kind: 'eating' | 'measure-time' | 'overdue'; meal: Meal; dueAt: Date }
  // 측정 시점을 몰라 남은 시간 없이 식사 중만
  | { kind: 'eating-open'; meal: Meal }
  // 병원 기준에 없는 끼니를 먹는 중. 식후 측정 없음
  | { kind: 'eating-free'; meal: Meal }
  | { kind: 'saved'; record: GlucoseRecord; nextMeal: MealType }
  // 오늘 하루 정리. complete면 병원 기준 측정을 다 함, 아니면 끼니만 끝남
  | { kind: 'all-done'; count: number; complete: boolean }

// 오늘 식후 측정을 놓친 끼니(건너뜀·기록함 · 병원 기준에 없는 끼니 제외, 측정할 시간이 지남)
export function getMissedMeals(
  meals: Meal[],
  records: GlucoseRecord[],
  hours: number | null,
  now: Date,
  slots: MeasureSlotKey[] = MEASURE_SLOT_ORDER,
) {
  if (!hours) return []
  return meals
    .filter((meal) => isSameDay(new Date(meal.startedAt), now) && !meal.skipped)
    .filter((meal) => measuresAfter(meal.type, slots))
    .filter((meal) => !records.some((record) => record.mealId === meal.id))
    .map((meal) => ({ meal, dueAt: getDueAt(meal, hours) }))
    .filter(({ dueAt }) => now.getTime() - dueAt.getTime() >= MEASURE_WINDOW_MS)
}

// 그 측정 칸을 기록했는지
function isSlotMeasured(records: GlucoseRecord[], slot: MeasureSlotKey) {
  return slot === 'fasting' || slot === 'bedtime'
    ? records.some((record) => record.slot === slot)
    : records.some((record) => record.slot === 'post-meal' && record.mealType === slot)
}

// 오늘 병원 기준 측정을 건너뜀 없이 실제로 다 기록했는지
function isAllMeasured(
  meals: Meal[],
  records: GlucoseRecord[],
  now: Date,
  slots: MeasureSlotKey[],
) {
  const today = records.filter((record) => isRecordOfDay(record, meals, now))
  return slots.length > 0 && slots.every((slot) => isSlotMeasured(today, slot))
}

// 오늘 병원 기준 측정을 다 했으면 기록한 수. 남았으면 null. 건너뛴 끼니는 한 것으로 봄
export function getAllDoneCount(
  meals: Meal[],
  records: GlucoseRecord[],
  now: Date,
  slots: MeasureSlotKey[],
) {
  if (slots.length === 0) return null
  const today = records.filter((record) => isRecordOfDay(record, meals, now))
  const skipped = meals.filter((meal) => meal.skipped && isSameDay(new Date(meal.startedAt), now))
  let count = 0
  for (const slot of slots) {
    const done = isSlotMeasured(today, slot)
    if (done) count += 1
    else if (!skipped.some((meal) => meal.type === slot)) return null
  }
  return count > 0 ? count : null
}

// 저녁 이후(21시~)인지. 놓친 측정은 빨강 없이 나중에 채우기
export function isDayEnd(now: Date) {
  return now.getHours() >= DAY_END_HOUR
}

// 잰 시각이 가장 늦은 기록. 지난 기록을 나중에 채우면 배열 끝에 붙어 순서로는 못 믿어서
function getLatestRecord(records: GlucoseRecord[]) {
  return records.reduce<GlucoseRecord | undefined>(
    (latest, record) =>
      !latest || new Date(record.measuredAt) >= new Date(latest.measuredAt) ? record : latest,
    undefined,
  )
}

// 히어로 카드 상태 우선순위: 측정 대기 > 저장 직후 > 모두 완료 > 하루 정리 > 식사 전 > 첫날
export function getHeroState(
  meals: Meal[],
  records: GlucoseRecord[],
  hours: number | null,
  now: Date,
  slots: MeasureSlotKey[] = MEASURE_SLOT_ORDER,
): HeroState {
  const pending = getPendingMeal(meals, records, hours, now, slots)
  const missed = isDayEnd(now) ? getMissedMeals(meals, records, hours, now, slots) : []
  if (pending) {
    const diff = now.getTime() - pending.dueAt.getTime()
    const kind = diff < 0 ? 'eating' : diff < MEASURE_WINDOW_MS ? 'measure-time' : 'overdue'
    // 저녁 이후엔 시간 지남 대신 하루 정리
    if (!(kind === 'overdue' && missed.length > 0)) return { kind, ...pending }
  }
  const openMeal = hours ? null : getOpenMeal(meals, records, now, slots)
  if (openMeal) return { kind: 'eating-open', meal: openMeal }
  const freeMeal = getFreeMeal(meals, records, now, slots)
  if (freeMeal) return { kind: 'eating-free', meal: freeMeal }

  const nextMeal = getNextMealType(meals, now)
  // 저녁까지 다 시작했거나 늦은 밤까지 저녁을 걸러 더 시작할 끼니가 없는 상태. 끝낸 끼니를 다시 제안하지 않게
  const noMoreMeals = !hasUnstartedMeal(meals, now) || isDinnerSkipped(now)
  const lastRecord = getLatestRecord(records)
  // 저장 직후 카드도 다음 끼니를 제안하므로, 남은 끼니가 없으면 건너뛰고 하루 정리로
  if (
    !noMoreMeals &&
    lastRecord &&
    now.getTime() - new Date(lastRecord.measuredAt).getTime() < JUST_SAVED_MS
  ) {
    return { kind: 'saved', record: lastRecord, nextMeal }
  }

  // 모두 완료는 저녁 이후거나 세 끼를 다 시작했을 때만. 남은 식사를 시작할 수 있게
  const allMealsStarted = MEAL_ORDER.every((type) =>
    meals.some((meal) => meal.type === type && isSameDay(new Date(meal.startedAt), now)),
  )
  const doneCount = getAllDoneCount(meals, records, now, slots)
  // 건너뛴 측정이 있으면 하루 정리는 하되 "다 재었어요"는 아님
  const complete = isAllMeasured(meals, records, now, slots)
  const missedNow = getMissedMeals(meals, records, hours, now, slots)
  const noMissed = missedNow.length === 0
  if (doneCount !== null && noMissed && (isDayEnd(now) || allMealsStarted)) {
    return { kind: 'all-done', count: doneCount, complete }
  }
  if (missed.length > 0) return { kind: 'day-end', ...missed[missed.length - 1] }
  // 늦은 밤엔 처음이어도 저녁 시작 대신 하루 정리로
  if (meals.length === 0 && records.length === 0 && !isDinnerSkipped(now)) {
    return { kind: 'first-day' }
  }

  // 더 시작할 끼니가 없으면 끝낸 끼니를 다시 제안하지 않음. 놓친 식후 측정은 채우도록, 없으면 하루 정리
  if (noMoreMeals) {
    if (missedNow.length > 0) return { kind: 'day-end', ...missedNow[missedNow.length - 1] }
    const todayCount = records.filter((record) => isRecordOfDay(record, meals, now)).length
    return { kind: 'all-done', count: doneCount ?? todayCount, complete }
  }

  // 지난 날 기록을 나중에 채워 넣어도 오늘 기록 중 마지막을 보여 줌
  const lastRecordToday = getLatestRecord(
    records.filter((record) => isRecordOfDay(record, meals, now)),
  )
  return { kind: 'before-meal', nextMeal, lastRecord: lastRecordToday }
}
