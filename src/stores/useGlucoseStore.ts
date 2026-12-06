import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getErrorCode, isRetryableError } from '@/api/axios'
import {
  createInsulinLog,
  deleteInsulinLog,
  updateInsulinLog,
  type InsulinInput,
} from '@/api/insulin'
import { getFood } from '@/api/foods'
import { applyMealItems, toMealContent, type MealItemSummary } from '@/api/mealItems'
import {
  createMeal,
  deleteMeal,
  restoreMeal as restoreMealApi,
  skipMealMeasure,
  updateMealStart,
  type ServerMeal,
} from '@/api/meals'
import {
  createReading,
  deleteReading,
  linkReadingToMeal,
  restoreReading,
  updateReading,
  type ReadingChanges,
} from '@/api/readings'
import { deleteRecordsRange, getRecords } from '@/api/records'
import type {
  GlucoseRecord,
  InsulinRecord,
  Meal,
  MealType,
  MeasureTarget,
  MeterLimit,
  NutritionEdits,
  Portion,
} from '@/types/glucose'
import { useFoodStore } from '@/stores/useFoodStore'
import { addDays, startOfDay, toServerDayStart } from '@/utils/date'

type GlucoseState = {
  meals: Meal[]
  records: GlucoseRecord[]
  // 기기에 먼저 적고 임시 id를 돌려줌
  startMeal: (type: MealType, now?: Date) => string
  skipMeal: (mealId: string) => void
  // nutritionEdits를 안 넘기면 원래 고친 값 유지
  setMealContent: (
    mealId: string,
    foods: string[],
    portion?: Portion,
    nutritionEdits?: NutritionEdits,
    stapleGrams?: number,
  ) => void
  // 사진으로 적은 끼니의 AI 후보·음식별 양
  setMealPhotoInfo: (mealId: string, info: Pick<Meal, 'aiCandidates' | 'portions'>) => void
  // 서버에 저장된 기록을 기기에 추가
  addRecord: (record: GlucoseRecord) => void
  updateRecord: (id: string, changes: { value?: number; measuredAt: string }, now?: Date) => void
  deleteRecord: (id: string, now?: Date) => void
  // 지운 기록. 화면·리포트에선 빼고 기록용으로만 보관
  // deletePending: 기기에서만 지웠는데 서버에 닿았을 수 있어 연결되면 서버에서도 지울 혈당
  deletedRecords: (GlucoseRecord & { deletedAt: string; deletePending?: boolean })[]
  insulins: InsulinRecord[]
  // 이 기기에서 기록을 받아 둔 계정. 계정이 바뀌면 앞 계정 인슐린을 비움
  syncedUserId: number | null
  // 인슐린을 받아 둔 계정. 예전 버전 저장값 호환용으로 남김
  insulinSyncedUserId: number | null
}

// 뺀 음식의 고친 값은 버림. 남는 게 없으면 없음
function keepEdits(edits: NutritionEdits | undefined, foods: string[]) {
  const kept = Object.entries(edits ?? {}).filter(([name]) => foods.includes(name))
  return kept.length > 0 ? Object.fromEntries(kept) : undefined
}

// 서버 기록을 기기(localStorage)에도 둠
export const useGlucoseStore = create<GlucoseState>()(
  persist(
    (set) => ({
      meals: [],
      records: [],
      startMeal: (type, now = new Date()) => {
        const id = crypto.randomUUID()
        set((state) => ({
          meals: [
            ...state.meals,
            { id, type, startedAt: now.toISOString(), skipped: false, pending: true },
          ],
        }))
        return id
      },
      skipMeal: (mealId) =>
        set((state) => ({
          meals: state.meals.map((meal) =>
            meal.id === mealId ? { ...meal, skipped: true } : meal,
          ),
        })),
      setMealContent: (mealId, foods, portion, nutritionEdits, stapleGrams) =>
        set((state) => ({
          meals: state.meals.map((meal) =>
            meal.id === mealId
              ? {
                  ...meal,
                  foods,
                  portion,
                  stapleGrams,
                  nutritionEdits: keepEdits(nutritionEdits ?? meal.nutritionEdits, foods),
                  itemsPending: true,
                }
              : meal,
          ),
        })),
      setMealPhotoInfo: (mealId, info) =>
        set((state) => ({
          meals: state.meals.map((meal) =>
            meal.id === mealId ? { ...meal, ...info, itemsPending: true } : meal,
          ),
        })),
      // 서버 동기화로 같은 기록이 먼저 들어왔으면 바꿔 끼움
      addRecord: (record) =>
        set((state) => ({
          records: [...state.records.filter((item) => item.id !== record.id), record],
        })),
      updateRecord: (id, changes, now = new Date()) =>
        set((state) => ({
          records: state.records.map((record) =>
            record.id === id
              ? {
                  ...record,
                  // 값을 안 보냈으면(HI · LO 그대로 시각만) 값은 그대로
                  ...(changes.value !== undefined && { value: changes.value }),
                  measuredAt: changes.measuredAt,
                  editedAt: now.toISOString(),
                  original: record.original ?? {
                    value: record.value,
                    measuredAt: record.measuredAt,
                  },
                }
              : record,
          ),
        })),
      deletedRecords: [],
      deleteRecord: (id, now = new Date()) =>
        set((state) => {
          const target = state.records.find((record) => record.id === id)
          if (!target) return state
          return {
            records: state.records.filter((record) => record.id !== id),
            deletedRecords: [...state.deletedRecords, { ...target, deletedAt: now.toISOString() }],
          }
        }),
      insulins: [],
      syncedUserId: null,
      insulinSyncedUserId: null,
    }),
    { name: 'dangdang-glucose' },
  ),
)

// 서버 번호를 받은 식사의 옛 번호. 그사이 저장한 혈당이 옛 번호를 들고 와도 찾게
const registeredMealIds = new Map<string, string>()

// 보내는 중인 식사. 로그인 동기화와 로그아웃 전 보내기가 겹쳐도 한 번만 등록
const sendingMeals = new Map<string, Promise<boolean>>()

// 기기에만 있던 식사를 서버에 보내고 서버 id로 바꿈. 실패하면 pending 그대로
function sendPendingMeal(meal: Meal, offline: boolean) {
  const sending = sendingMeals.get(meal.id)
  if (sending) return sending
  // 그사이 이미 보냈으면 다시 등록하지 않음
  const latest = useGlucoseStore.getState().meals.find((item) => item.id === meal.id)
  if (!latest?.pending) return Promise.resolve(!!latest)
  const job = registerMeal(latest, offline).finally(() => sendingMeals.delete(meal.id))
  sendingMeals.set(meal.id, job)
  return job
}

async function registerMeal(meal: Meal, offline: boolean) {
  try {
    const saved = await createMeal(meal.type, new Date(meal.startedAt), offline)
    registeredMealIds.set(meal.id, saved.id)
    useGlucoseStore.setState((state) => ({
      // 서버 동기화로 같은 식사가 먼저 들어왔으면 음식 정보가 있는 기기 쪽만 남김
      meals: state.meals
        .filter((item) => item.id !== saved.id)
        .map((item) =>
          item.id === meal.id
            ? { ...item, id: saved.id, pending: undefined, updatedAt: saved.updatedAt }
            : item,
        ),
      // 그사이 이 끼니에 붙인 혈당 기록도 서버 id로
      records: state.records.map((record) =>
        record.mealId === meal.id ? { ...record, mealId: saved.id } : record,
      ),
    }))
    // 못 보낸 사이 적은 음식도 이어서 보냄
    void pushMealItems(saved.id)
    // 못 보낸 사이 건너뛴 끼니면 서버에도 건너뜀으로(놓친 측정 · 알림 정리). 실패해도 식사 등록은 그대로
    const current = useGlucoseStore.getState().meals.find((item) => item.id === saved.id)
    if (current?.skipped) await sendSkip(saved.id)
    // 못 보낸 사이 적은 혈당도 서버에서 이 끼니와 이어 줌
    await linkUnlinkedRecords()
    return true
  } catch {
    return false
  }
}

// 음식 이름으로 코드 · 주식 여부 · 내 음식 영양값을 다시 찾을 목록
const getKnownFoods = () => {
  const { myFoods, pickedFoods } = useFoodStore.getState()
  return [...myFoods, ...pickedFoods]
}

// 받아 오는 중인 식품코드. 같은 음식을 여러 번 받지 않게
const fetchingFoods = new Set<string>()
// 음식 상세는 하나씩 차례로 받음(지난 기록이 많아도 요청이 몰리지 않게)
let foodQueue = Promise.resolve()

// 다른 기기에서 고른 음식도 이 기기가 알게 남김. 음식 상세를 받은 뒤에만 남김(이름 · 단위 · 주식 · 영양값)
function rememberServerFoods(items: MealItemSummary[]) {
  const knownFoods = getKnownFoods()
  const codes = new Set(knownFoods.flatMap((food) => (food.code ? [food.code] : [])))
  const names = new Set(knownFoods.map((food) => food.name))
  const products = new Set(knownFoods.flatMap((food) => (food.productId ? [food.name] : [])))
  items.forEach((item) => {
    // 상점 상품은 이름 · 번호만(단위는 개). 같은 이름 음식이 있어도 상품으로 남김
    if (item.productId) {
      if (!products.has(item.name)) {
        useFoodStore
          .getState()
          .rememberFood({ name: item.name, unit: '개', productId: String(item.productId) })
        products.add(item.name)
      }
      return
    }
    const code = item.foodCode
    if (!code || codes.has(code) || names.has(item.name) || fetchingFoods.has(code)) return
    fetchingFoods.add(code)
    foodQueue = foodQueue
      .then(() => getFood(code))
      .then(({ food }) => {
        // 받는 사이 같은 이름 상품을 골랐으면 덮지 않음(rememberFood는 같은 이름을 바꿔 끼움)
        const picked = useFoodStore.getState().pickedFoods
        if (picked.some((known) => known.name === item.name && known.productId)) return
        useFoodStore.getState().rememberFood({ ...food, name: item.name })
      })
      .catch(() => {})
      .finally(() => fetchingFoods.delete(code))
  })
}

// 서버 식사를 기기 식사에 합침. 기기에서 고치고 못 보낸 음식은 기기 값, 아니면 서버 항목
export function mergeServerMeal(server: ServerMeal, local?: Meal): Meal {
  const { items, ...base } = server
  const meal: Meal = local ? { ...local, ...base } : { skipped: false, ...base }
  if (items) rememberServerFoods(items)
  if (!items || meal.itemsPending) return meal
  // 항목 API 전에 기기에만 적은 음식은 서버로 옮김
  if (items.length === 0) return meal.foods?.length ? { ...meal, itemsPending: true } : meal
  return { ...meal, ...toMealContent(items, getKnownFoods(), meal.startedAt) }
}

// 같은 식사를 동시에 맞추면 항목이 두 번 생겨서 차례로
const pushing = new Map<string, Promise<boolean>>()

async function pushMealItemsOnce(mealId: string) {
  const meal = useGlucoseStore.getState().meals.find((item) => item.id === mealId)
  if (!meal || meal.pending || !meal.itemsPending) return true
  let latestUpdatedAt: string | undefined
  try {
    latestUpdatedAt = await applyMealItems(meal, getKnownFoods())
  } catch (error) {
    // 서버에서 지운 식사면 더 보내지 않음
    if (getErrorCode(error) !== 'MEAL_40401') return false
  }
  // 보내는 사이 또 고쳤으면 다음 차례에 다시 보냄. 동기화로 객체만 바뀐 건 같은 내용으로 봄
  const same = (item: Meal) =>
    item.foods === meal.foods &&
    item.portion === meal.portion &&
    item.stapleGrams === meal.stapleGrams &&
    item.portions === meal.portions &&
    item.nutritionEdits === meal.nutritionEdits
  useGlucoseStore.setState((state) => ({
    meals: state.meals.map((item) =>
      item.id === mealId && same(item)
        ? { ...item, itemsPending: undefined, updatedAt: latestUpdatedAt ?? item.updatedAt }
        : item,
    ),
  }))
  return true
}

// 기기 끼니 내용을 서버 항목으로 맞춤. 실패하면 itemsPending으로 남겨 동기화 때 다시
export function pushMealItems(mealId: string) {
  const prev = pushing.get(mealId) ?? Promise.resolve(true)
  const next = prev.then(() => pushMealItemsOnce(mealId))
  pushing.set(mealId, next)
  void next.finally(() => {
    if (pushing.get(mealId) === next) pushing.delete(mealId)
  })
  return next
}

// 끼니 내용은 기기에 먼저 적고 서버에 보냄. 못 보낸 식사면 식사를 보낼 때 같이
export function saveMealContent(
  mealId: string,
  foods: string[],
  portion?: Portion,
  nutritionEdits?: NutritionEdits,
  stapleGrams?: number,
) {
  // 방금 만든 끼니가 그사이 서버 번호를 받았으면 그 번호로. 옛 로컬 id로 저장하면 어긋나 음식이 안 올라감
  const id = registeredMealIds.get(mealId) ?? mealId
  useGlucoseStore.getState().setMealContent(id, foods, portion, nutritionEdits, stapleGrams)
  return pushMealItems(id)
}

// 사진으로 적은 정보(후보 · 음식별 양)도 저장 직전 서버 번호로 보정. 옛 로컬 id면 끼니를 못 찾아 양이 유실됨
export function saveMealPhotoInfo(mealId: string, info: Pick<Meal, 'aiCandidates' | 'portions'>) {
  const id = registeredMealIds.get(mealId) ?? mealId
  useGlucoseStore.getState().setMealPhotoInfo(id, info)
}

// 시작 중인 식사. 같은 끼니를 연달아 눌러도 하나만(다른 끼니는 따로)
const startingMeals = new Map<MealType, Promise<boolean>>()

// 식사 시작은 원탭이라 기기에 먼저 적고 서버에 보냄. 실패하면 pending으로 남겨 동기화 때 다시 보냄
export function saveMealStart(type: MealType, now = new Date()) {
  const starting = startingMeals.get(type)
  if (starting) return starting
  const id = useGlucoseStore.getState().startMeal(type, now)
  const meal = useGlucoseStore.getState().meals.find((item) => item.id === id)
  const job = (meal ? sendPendingMeal(meal, false) : Promise.resolve(false)).finally(() => {
    startingMeals.delete(type)
  })
  startingMeals.set(type, job)
  return job
}

// 못 보낸 식사를 서버로. 실패한 식사는 pending 그대로
async function sendPendingMeals() {
  const pending = useGlucoseStore.getState().meals.filter((meal) => meal.pending)
  for (const meal of pending) await sendPendingMeal(meal, true)
}

// 혈당계 글자의 끝값. 오프라인 저장 때 value 칸에 둠(HI 600 · LO 20)
const METER_VALUE: Record<MeterLimit, number> = { HI: 600, LO: 20 }

// 보내는 중인 혈당. 재연결·로그아웃 보내기가 겹쳐도 한 번만
const sendingReadings = new Map<string, Promise<boolean>>()

// 서버 번호를 받은 혈당의 옛 기기 번호. 보내기 전에 연 수정·되돌리기가 옛 번호로 와도 찾게
const registeredReadingIds = new Map<string, string>()

// 기기에만 있는 혈당이면 먼저 보내고 서버 번호를 돌려줌. 연결이 없거나 못 보내면 null(기기에서만 처리)
async function settlePendingReading(id: string) {
  const serverId = registeredReadingIds.get(id) ?? id
  const record = useGlucoseStore.getState().records.find((item) => item.id === serverId)
  if (!record?.pending) return serverId
  // 이미 보내는 중이면 연결과 상관없이 끝까지 기다림. 안 기다리면 고친 값이 덮이거나 지운 기록이 서버에 남음
  if (!navigator.onLine && !sendingReadings.has(serverId)) return null
  await sendPendingReading(record)
  return registeredReadingIds.get(id) ?? null
}

// 아직 서버에 못 보낸 혈당·식사 · 서버에서 못 지운 혈당 수. 로그아웃하면 사라지는 기록
export function countUnsentGlucose({
  records,
  meals,
  deletedRecords,
}: Pick<GlucoseState, 'records' | 'meals' | 'deletedRecords'>) {
  return (
    records.filter((record) => record.pending).length +
    deletedRecords.filter((record) => record.deletePending).length +
    meals.filter((meal) => meal.pending || meal.itemsPending || meal.skipPending).length
  )
}

// 기기에만 있는 혈당을 서버에 보내고 서버 id로 바꿈. 실패하면 pending 그대로
function sendPendingReading(record: GlucoseRecord) {
  const sending = sendingReadings.get(record.id)
  if (sending) return sending
  // 그사이 이미 보냈으면 다시 등록하지 않음
  const latest = useGlucoseStore.getState().records.find((item) => item.id === record.id)
  if (!latest?.pending) return Promise.resolve(!!latest)
  const job = registerReading(latest).finally(() => sendingReadings.delete(record.id))
  sendingReadings.set(record.id, job)
  return job
}

async function registerReading(record: GlucoseRecord) {
  // 끼니가 그사이 서버 번호를 받았으면 그 번호로. 아직 못 보낸 식사면 안 붙여 보냄
  const mealId = record.mealId && (registeredMealIds.get(record.mealId) ?? record.mealId)
  const meal = mealId
    ? useGlucoseStore.getState().meals.find((item) => item.id === mealId)
    : undefined
  const serverMealId = meal && !meal.pending ? mealId : undefined
  const value: number | MeterLimit = record.meterLimit ?? record.value
  try {
    let saved = await createReading(
      { slot: record.slot, mealType: record.mealType },
      value,
      new Date(record.measuredAt),
      serverMealId,
      // 기기 id를 멱등키로. 앞서 서버엔 닿았는데 응답만 유실돼 다시 보낼 때 중복 생성 막음
      record.id,
    )
    // 앞서 닿은 등록이면 그때 값이 돌아옴. 그사이 기기에서 고친 값을 다시 보냄(실패하면 pending 그대로 다음에 다시)
    const changes = getReplayChanges(saved, record, serverMealId)
    if (changes) {
      try {
        saved = await updateReading(saved.id, changes)
        recordEditedAt.set(saved.id, Date.now())
      } catch (error) {
        // 서버가 받아 주지 않는 값(시각 보정 등)이면 등록된 값으로 마무리. 끊김이면 다음에 다시
        if (isRetryableError(error)) throw error
      }
    }
    registeredReadingIds.set(record.id, saved.id)
    const next: GlucoseRecord = {
      ...saved,
      mealId: saved.mealId ?? mealId,
      mealType: record.mealType ?? saved.mealType,
      // 못 보낸 식사에 적었으면 식사를 보낸 뒤 서버에서 이어 줌
      ...(meal?.pending && !saved.mealId && { unlinked: true }),
    }
    useGlucoseStore.setState((state) => ({
      // 서버 동기화로 같은 기록이 먼저 들어왔으면 서버 쪽만 남김
      records: state.records
        .filter((item) => item.id !== saved.id)
        .map((item) => (item.id === record.id ? next : item)),
    }))
    // 그사이 식사를 이미 보냈으면 바로 이어 줌
    const current = mealId
      ? useGlucoseStore.getState().meals.find((item) => item.id === mealId)
      : undefined
    if (next.unlinked && current && !current.pending) void linkUnlinkedRecords()
    return true
  } catch (error) {
    // 응답을 못 받았으면 서버엔 저장됐을 수 있음. 기기에서 지울 때 서버에서도 지우게 표시
    if (isRetryableError(error)) {
      useGlucoseStore.setState((state) => ({
        records: state.records.map((item) =>
          item.id === record.id ? { ...item, sendTried: true } : item,
        ),
      }))
    }
    return false
  }
}

// 다시 보낸 등록에 서버가 예전 값을 돌려주면 기기 값과 다른 칸만 모음. 같으면 null
function getReplayChanges(
  saved: GlucoseRecord,
  local: GlucoseRecord,
  serverMealId?: string,
): ReadingChanges | null {
  const valueChanged =
    (saved.meterLimit ?? null) !== (local.meterLimit ?? null) ||
    (!local.meterLimit && saved.value !== local.value)
  // 기기 시계가 앞서 서버가 시각을 당긴 건 고친 게 아님
  const timeChanged =
    toTime(saved.measuredAt) !== toTime(local.measuredAt) && toTime(local.measuredAt) <= Date.now()
  const slotChanged =
    saved.slot !== local.slot || (!!saved.mealType && saved.mealType !== local.mealType)
  // 시점이 같아도 다른 날 끼니로 옮겼으면 식사 연결이 다름
  const mealChanged = !!serverMealId && saved.mealId !== serverMealId
  if (!valueChanged && !timeChanged && !slotChanged && !mealChanged) return null
  return {
    ...(valueChanged && !local.meterLimit && { value: local.value }),
    measuredAt: local.measuredAt,
    ...(slotChanged && { target: { slot: local.slot, mealType: local.mealType } }),
    ...((slotChanged || mealChanged) && serverMealId && { mealId: serverMealId }),
  }
}

// 못 보낸 혈당을 서버로. 실패한 혈당은 pending 그대로
async function sendPendingReadings() {
  const pending = useGlucoseStore.getState().records.filter((record) => record.pending)
  for (const record of pending) await sendPendingReading(record)
}

// 오프라인일 때 혈당을 기기에 두고 큐에 넣음. 연결되면 식사처럼 자동 전송
export function queueReading(
  target: MeasureTarget,
  value: number | MeterLimit,
  measuredAt: Date,
  // 온라인 저장이 끊겨 기기에 둘 때, 그 저장이 쓰던 멱등키를 이어받아 중복 전송을 막음
  id = crypto.randomUUID(),
): GlucoseRecord {
  const meal = target.mealId
    ? useGlucoseStore.getState().meals.find((item) => item.id === target.mealId)
    : undefined
  const record: GlucoseRecord = {
    id,
    slot: target.slot,
    mealType: target.mealType,
    mealId: target.mealId,
    measuredAt: measuredAt.toISOString(),
    pending: true,
    ...(typeof value === 'number' ? { value } : { value: METER_VALUE[value], meterLimit: value }),
    // 못 보낸 식사에 적었으면 식사를 보낸 뒤 이어 줌
    ...(meal?.pending && { unlinked: true }),
  }
  useGlucoseStore.getState().addRecord(record)
  void sendPendingReading(record)
  return record
}

// 로그아웃 전·재연결 때 못 보낸 식사 · 혈당 · 음식 · 건너뛰기를 한 번 보냄. 기기 기록을 지우기 전에 이 계정으로
export async function sendUnsentGlucose() {
  await sendPendingMeals()
  await sendPendingReadings()
  await sendPendingDeletes()
  await pushUnsentItems()
}

// 기기에서만 지웠지만 서버에 닿았을 수 있는 혈당. 같은 멱등키로 서버 번호를 받아 서버에서도 지움
async function sendPendingDeletes() {
  const targets = useGlucoseStore.getState().deletedRecords.filter((record) => record.deletePending)
  for (const record of targets) {
    const done = (serverId?: string) =>
      useGlucoseStore.setState((state) => ({
        deletedRecords: state.deletedRecords.map((item) =>
          item.id === record.id
            ? {
                ...item,
                // 서버에서 지웠으면 서버 번호로 바꿔 5분 안 되돌리기는 서버 복구로
                ...(serverId && { id: serverId, pending: undefined }),
                deletePending: undefined,
              }
            : item,
        ),
      }))
    try {
      const saved = await createReading(
        { slot: record.slot, mealType: record.mealType },
        record.meterLimit ?? record.value,
        new Date(record.measuredAt),
        undefined,
        record.id,
      )
      try {
        await deleteReading(saved.id)
      } catch (error) {
        if (getErrorCode(error) !== 'READING_40401') throw error
      }
      removedRecordAt.set(saved.id, Date.now())
      registeredReadingIds.set(record.id, saved.id)
      done(saved.id)
    } catch (error) {
      // 끊김 · 서버 오류만 다음에 다시
      if (!isRetryableError(error)) done()
    }
  }
}

// 못 보낸 식사에 적은 혈당을 서버 식사와 이어 줌. 실패하면 다음 동기화 때 다시
async function linkUnlinkedRecords() {
  const { records, meals } = useGlucoseStore.getState()
  const targets = records.flatMap((record) => {
    // 아직 기기에만 있는(pending) 혈당은 서버에 없어 이어 주지 않음. 서버로 보낸 뒤 처리
    const meal =
      record.unlinked && !record.pending
        ? meals.find((item) => item.id === record.mealId)
        : undefined
    return meal && !meal.pending ? [{ record, meal }] : []
  })
  await Promise.all(
    targets.map(async ({ record, meal }) => {
      try {
        const saved = await linkReadingToMeal(record.id, meal.id)
        useGlucoseStore.setState((state) => ({
          records: state.records.map((item) =>
            item.id === record.id
              ? { ...item, ...saved, mealId: saved.mealId ?? meal.id, unlinked: undefined }
              : item,
          ),
        }))
      } catch (error) {
        // 끊김 · 서버 오류만 다음에 다시. 지운 혈당은 빼고, 다시 해도 안 될 실패(식사 시작 앞 등)는 접음
        if (isRetryableError(error)) return
        if (getErrorCode(error) === 'READING_40401') dropRecord(record.id)
        else clearUnlinked(record.id)
      }
    }),
  )
}

// 더 이어 주지 않음
const clearUnlinked = (id: string) =>
  useGlucoseStore.setState((state) => ({
    records: state.records.map((record) =>
      record.id === id ? { ...record, unlinked: undefined } : record,
    ),
  }))

// 서버에서 이미 지운 혈당. 기기에서도 뺌
const dropRecord = (id: string) =>
  useGlucoseStore.setState((state) => ({
    records: state.records.filter((record) => record.id !== id),
  }))

// 못 보낸 음식 · 양을 서버 식사에 다시 붙임
async function pushUnsentItems() {
  const { meals } = useGlucoseStore.getState()
  await Promise.all([
    linkUnlinkedRecords(),
    ...meals.filter((meal) => meal.itemsPending).map((meal) => pushMealItems(meal.id)),
    // 못 보낸 건너뛰기도 다시(서버가 식후 알림을 계속 보내지 않게)
    ...meals.filter((meal) => meal.skipPending && !meal.pending).map((meal) => sendSkip(meal.id)),
  ])
}

// 받는 사이 지운 · 고친 인슐린. 늦게 온 응답이 되살리거나 고치기 전 값으로 덮지 않게
const removedInsulinIds = new Set<string>()
const insulinEditedAt = new Map<string, number>()

// 서버 인슐린을 기기 목록에 합침. 예전 기록 · 요청 중 새로 적은 건 남기고, 요청 전에 있던 것 중 서버에 없는 것만 뺌
function mergeInsulins(
  local: InsulinRecord[],
  server: InsulinRecord[],
  inRange: (iso: string) => boolean,
  known: Set<string>,
  startedAt: number,
  // 기록 조회 인슐린은 고친 시각이 없어 기기에 있던 시각을 남김
  keepEditedAt = false,
) {
  const fresh = server.filter((insulin) => !removedInsulinIds.has(insulin.id))
  const serverById = new Map(fresh.map((insulin) => [insulin.id, insulin]))
  const editedSince = (id: string) => (insulinEditedAt.get(id) ?? 0) >= startedAt
  const kept = local.filter(
    (insulin) =>
      !insulin.server ||
      !inRange(insulin.takenAt) ||
      !known.has(insulin.id) ||
      serverById.has(insulin.id) ||
      editedSince(insulin.id),
  )
  const keptIds = new Set(kept.map((insulin) => insulin.id))
  return [
    ...kept.map((insulin) => {
      const server = serverById.get(insulin.id)
      if (editedSince(insulin.id) || !server) return insulin
      return keepEditedAt && server.editedAt && insulin.editedAt
        ? { ...server, editedAt: insulin.editedAt }
        : server
    }),
    ...fresh.filter((insulin) => !keptIds.has(insulin.id)),
  ].sort((a, b) => toTime(a.takenAt) - toTime(b.takenAt))
}

// 앱 켤 때 받는 최근 기간. 서버 기간 조회 상한(31일)
export const RANGE_MAX_DAYS = 31

// from~to(둘 다 포함, 최대 31일) 혈당 · 식사 · 인슐린을 서버와 맞춤. 기록 조회가 인슐린도 줘서 한 번에
export function syncRange(from: Date, to: Date) {
  return syncServerRange(() => getRecords(from, to))
}

// 앱 켤 때 · 로그인 뒤. 처음 받는 계정도 최근 31일만, 더 지난 날은 그 날을 볼 때 받음
export async function syncGlucose(userId: number) {
  const { syncedUserId } = useGlucoseStore.getState()
  // 다른 계정 인슐린은 바로 비움. 다른 계정 식사 · 혈당은 로그인 때(claimDevice) 비움
  if (syncedUserId !== null && syncedUserId !== userId) {
    useGlucoseStore.setState({ insulins: [], insulinSyncedUserId: null })
  }
  await sendPendingMeals()
  await sendPendingReadings()
  await sendPendingDeletes()
  const today = startOfDay(new Date())
  await syncRange(addDays(today, -(RANGE_MAX_DAYS - 1)), today)
  useGlucoseStore.setState({ syncedUserId: userId, insulinSyncedUserId: userId })
  await pushUnsentItems()
}

// 서버에 등록한 뒤 기기에 반영. 서버에 있는 식사면 끼니도 서버에 연결, 못 보낸 식사면 기기에서만
// value가 HI · LO면 혈당계 글자로 저장
export async function saveRecord(
  target: MeasureTarget,
  value: number | MeterLimit,
  measuredAt: Date,
  clientRequestId?: string,
) {
  const meal = useGlucoseStore.getState().meals.find((item) => item.id === target.mealId)
  const serverMealId = meal && !meal.pending ? meal.id : undefined
  const saved = await createReading(target, value, measuredAt, serverMealId, clientRequestId)
  // 저장하는 사이 식사가 서버 번호를 받았으면 새 번호로
  const mealId = target.mealId && (registeredMealIds.get(target.mealId) ?? target.mealId)
  const record = {
    ...saved,
    mealId: saved.mealId ?? mealId,
    mealType: target.mealType ?? saved.mealType,
    // 못 보낸 식사에 적었으면 식사를 보낸 뒤 서버에서 이어 줌
    ...(meal?.pending && !saved.mealId && { unlinked: true }),
  }
  useGlucoseStore.getState().addRecord(record)
  // 그사이 식사를 이미 보냈으면 바로 이어 줌
  const current = useGlucoseStore.getState().meals.find((item) => item.id === mealId)
  if (record.unlinked && current && !current.pending) void linkUnlinkedRecords()
  return record
}

// 서버에 인슐린을 저장한 뒤 기기에도 추가
export async function saveInsulin(input: InsulinInput) {
  const saved = await createInsulinLog(input)
  useGlucoseStore.setState((state) => ({
    insulins: [...state.insulins, saved].sort((a, b) => toTime(a.takenAt) - toTime(b.takenAt)),
  }))
  return saved
}

// 서버에서 이미 지운 인슐린(다른 기기 등). 기기에서도 뺌
const isInsulinGone = (error: unknown) => getErrorCode(error) === 'INSULIN_40401'

const dropInsulin = (id: string) =>
  useGlucoseStore.setState((state) => ({
    insulins: state.insulins.filter((insulin) => insulin.id !== id),
  }))

// 서버 인슐린을 고친 뒤 기기에도 반영. 서버에 없으면 기기에서 빼고 에러를 그대로 던짐
// expectedUpdatedAt은 시트를 연 시점의 값(스토어 현재값 아님)
export async function editInsulin(id: string, input: InsulinInput, expectedUpdatedAt?: string) {
  const before = useGlucoseStore.getState().insulins.find((insulin) => insulin.id === id)
  try {
    // 화면을 열 때 받은 updatedAt을 보내 그사이 다른 곳에서 고쳤는지 확인(409 INSULIN_40901)
    const saved = await updateInsulinLog(id, input, expectedUpdatedAt)
    insulinEditedAt.set(id, Date.now())
    useGlucoseStore.setState((state) => ({
      insulins: state.insulins
        .map((insulin) => (insulin.id === id ? saved : insulin))
        .sort((a, b) => toTime(a.takenAt) - toTime(b.takenAt)),
    }))
    return saved
  } catch (error) {
    if (isInsulinGone(error)) {
      removedInsulinIds.add(id)
      dropInsulin(id)
    }
    // 다른 곳에서 먼저 고쳤으면 그 날 기록을 다시 받아 최신 값으로
    if (getErrorCode(error) === 'INSULIN_40901' && before) await resyncDays([before.takenAt])
    throw error
  }
}

// 서버 인슐린을 지운 뒤 기기에서도 뺌. 이미 지운 기록이면 지운 것으로 봄
export async function removeInsulin(id: string) {
  try {
    await deleteInsulinLog(id)
  } catch (error) {
    if (!isInsulinGone(error)) throw error
  }
  removedInsulinIds.add(id)
  dropInsulin(id)
}

// 기간 하나의 서버 기록. to는 포함 안 함. 인슐린은 받아 온 화면만
type ServerRangeData = {
  range: { from: Date; to: Date }
  meals: ServerMeal[]
  records: GlucoseRecord[]
  insulins?: InsulinRecord[]
}

const toTime = (iso: string) => new Date(iso).getTime()

// 받는 사이 지운 식사 · 혈당과 고친 혈당. 늦게 온 응답이 되살리거나 고치기 전 값으로 덮지 않게 (인슐린과 같은 방식)
// 식사 · 혈당 번호가 겹칠 수 있어 따로 둠
const removedMealAt = new Map<string, number>()
const removedRecordAt = new Map<string, number>()
const recordEditedAt = new Map<string, number>()
const changedSince = (map: Map<string, number>, id: string, startedAt: number) =>
  (map.get(id) ?? 0) >= startedAt

// 기간 하나만 서버 기록으로 맞춤. 음식 · 건너뜀 · 처음 값처럼 기기에만 있는 정보는 유지
// 요청 전에 있던 기록 중 응답에 없는 것만 지움(서버에서 지운 것). 요청하는 사이 새로 적은 건 남김
export async function syncServerRange<T extends ServerRangeData>(load: () => Promise<T>) {
  const before = useGlucoseStore.getState()
  const knownMeals = new Set(before.meals.map((meal) => meal.id))
  const knownRecords = new Set(before.records.map((record) => record.id))
  const knownInsulins = new Set(before.insulins.map((insulin) => insulin.id))
  const startedAt = Date.now()
  const data = await load()
  const { from, to } = data.range
  const inRange = (iso: string) => {
    const time = new Date(iso)
    return time >= from && time < to
  }

  // 요청한 뒤 지운 기록은 응답에 있어도 버림
  const freshMeals = data.meals.filter((meal) => !changedSince(removedMealAt, meal.id, startedAt))
  const freshRecords = data.records.filter(
    (record) => !changedSince(removedRecordAt, record.id, startedAt),
  )

  useGlucoseStore.setState((state) => {
    const serverMeals = new Map(freshMeals.map((meal) => [meal.id, meal]))
    const keptMeals = state.meals.filter(
      (meal) =>
        meal.pending ||
        !inRange(meal.startedAt) ||
        !knownMeals.has(meal.id) ||
        serverMeals.has(meal.id),
    )
    const localMealIds = new Set(keptMeals.map((meal) => meal.id))
    const meals = [
      ...keptMeals.map((meal) => {
        const server = serverMeals.get(meal.id)
        return server ? mergeServerMeal(server, meal) : meal
      }),
      ...freshMeals
        .filter((meal) => !localMealIds.has(meal.id))
        .map((meal) => mergeServerMeal(meal)),
    ].sort((a, b) => toTime(a.startedAt) - toTime(b.startedAt))

    const serverRecords = new Map(freshRecords.map((record) => [record.id, record]))
    const keptRecords = state.records.filter(
      (record) =>
        // 기기에만 있는 혈당(오프라인 저장)은 서버에 없어도 남김
        record.pending ||
        !inRange(record.measuredAt) ||
        !knownRecords.has(record.id) ||
        serverRecords.has(record.id),
    )
    const localRecordIds = new Set(keptRecords.map((record) => record.id))
    const records = [
      ...keptRecords.map((record) => {
        const server = serverRecords.get(record.id)
        // 요청한 뒤 고쳤으면 고친 기기 값 유지
        if (changedSince(recordEditedAt, record.id, startedAt)) return record
        // 끼니 연결은 서버에 없을 때만 기기 값으로
        return server
          ? {
              ...record,
              ...server,
              mealId: server.mealId ?? record.mealId,
              mealType: server.mealType ?? record.mealType,
              unlinked: server.mealId ? undefined : record.unlinked,
            }
          : record
      }),
      ...freshRecords.filter((record) => !localRecordIds.has(record.id)),
    ].sort((a, b) => toTime(a.measuredAt) - toTime(b.measuredAt))

    if (!data.insulins) return { meals, records }
    const insulins = mergeInsulins(
      state.insulins,
      data.insulins,
      inRange,
      knownInsulins,
      startedAt,
      true,
    )
    return { meals, records, insulins }
  })
  return data
}

// 서버가 다시 판정한 값으로 바꿈. 시점을 안 바꾸면 끼니 연결 · 처음 값은 기기 값 유지, 충돌(409)이면 다시 받고 던짐
// expectedUpdatedAt은 시트를 연 시점의 값(스토어 현재값 아님). 그사이 동기화가 바꿔도 충돌을 놓치지 않게
export async function editRecord(
  pendingOrServerId: string,
  changes: ReadingChanges,
  expectedUpdatedAt?: string,
): Promise<'server' | 'local'> {
  const id = await settlePendingReading(pendingOrServerId)
  // 아직 못 보낸 혈당은 기기에서만 고침. 나중에 보낼 때 고친 값으로 등록됨
  if (id === null) {
    useGlucoseStore.setState((state) => ({
      records: state.records.map((record) =>
        record.id === pendingOrServerId
          ? {
              ...record,
              // 숫자를 적으면 HI · LO 글자 기록에서 숫자 기록으로
              ...(changes.value !== undefined && { value: changes.value, meterLimit: null }),
              measuredAt: changes.measuredAt,
              // 시점을 바꾸면 끼니 연결도 새로. 공복 · 자기 전이면 끊김
              ...(changes.target && {
                slot: changes.target.slot,
                mealType: changes.target.mealType,
                mealId: changes.mealId,
                unlinked: undefined,
              }),
              ...(!changes.target && changes.mealId && { mealId: changes.mealId }),
            }
          : record,
      ),
    }))
    return 'local'
  }
  const before = useGlucoseStore.getState().records.find((record) => record.id === id)
  try {
    // 화면을 열 때 받은 updatedAt을 보내 그사이 다른 곳에서 고쳤는지 확인(409 READING_40903)
    const saved = await updateReading(id, { ...changes, expectedUpdatedAt })
    recordEditedAt.set(id, Date.now())
    useGlucoseStore.getState().updateRecord(id, changes)
    useGlucoseStore.setState((state) => ({
      records: state.records.map((record) =>
        record.id === id
          ? {
              ...record,
              ...saved,
              mealId: changes.target ? saved.mealId : (saved.mealId ?? record.mealId),
              mealType: changes.target
                ? (changes.target.mealType ?? saved.mealType)
                : (saved.mealType ?? record.mealType),
            }
          : record,
      ),
    }))
    return 'server'
  } catch (error) {
    // 다른 곳에서 이미 지운 혈당이면 기기에서도 뺌
    if (getErrorCode(error) === 'READING_40401') dropRecord(id)
    if (getErrorCode(error) === 'READING_40903') {
      // 옮기려던 날과 원래 날을 둘 다 다시 받음(옛 값이 원래 날에 남지 않게)
      await resyncDays([changes.measuredAt, ...(before ? [before.measuredAt] : [])])
    }
    throw error
  }
}

// 같은 끼니의 시작 시각 고치기는 차례로. 늦게 끝난 앞 요청이 마지막에 고른 시각을 덮지 않게
const mealStartQueue = new Map<string, Promise<void>>()

// 식사 시작 시각 고치기. 아직 서버에 안 간 끼니는 기기에서만
// expectedUpdatedAt은 시트를 연 시점의 값(스토어 현재값·동기화 값 아님)
export async function editMealStart(id: string, startedAt: Date, expectedUpdatedAt?: string) {
  const run = (mealStartQueue.get(id) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const meal = useGlucoseStore.getState().meals.find((item) => item.id === id)
      if (!meal) return
      let nextUpdatedAt = expectedUpdatedAt ?? meal.updatedAt
      if (!meal.pending) {
        try {
          // 시트 연 시점 updatedAt으로 충돌 확인(409 MEAL_40901). 갱신값을 받아 다음 수정에 씀
          nextUpdatedAt = (await updateMealStart(id, startedAt, nextUpdatedAt)) ?? nextUpdatedAt
        } catch (error) {
          // 다른 곳에서 먼저 고쳤으면 그 날 기록을 다시 받아 최신 식사로
          if (getErrorCode(error) === 'MEAL_40901') await resyncDays([meal.startedAt])
          throw error
        }
      }
      useGlucoseStore.setState((state) => ({
        meals: state.meals
          .map((item) =>
            item.id === id
              ? { ...item, startedAt: startedAt.toISOString(), updatedAt: nextUpdatedAt }
              : item,
          )
          .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()),
      }))
      // 재야 할 시각이 바뀌어 서버가 다시 판정한 식후 혈당을 받음
      if (!meal.pending) void resyncDays([meal.startedAt, startedAt.toISOString()])
    })
  mealStartQueue.set(id, run)
  try {
    await run
  } finally {
    if (mealStartQueue.get(id) === run) mealStartQueue.delete(id)
  }
}

// 서버에서 지운 뒤 기기에서도 뺌. 아직 서버에 안 간 끼니는 기기에서만. 실제로 지웠으면 true
export async function removeMeal(id: string) {
  // 전송 중이면 끝난 뒤(서버 id를 받은 뒤) 지움. 안 그러면 서버에 식사가 남음
  const sending = sendingMeals.get(id)
  if (sending) await sending
  // 전송으로 id가 서버 id로 바뀌었을 수 있음
  const targetId = registeredMealIds.get(id) ?? id
  const meal = useGlucoseStore.getState().meals.find((item) => item.id === targetId)
  if (!meal) return false
  if (!meal.pending) {
    await deleteMeal(targetId)
    removedMealAt.set(targetId, Date.now())
  }
  removedMeals.set(targetId, meal)
  // 되돌릴 수 있는 5분이 지나면 잊음
  window.setTimeout(() => removedMeals.delete(targetId), UNDO_MS)
  useGlucoseStore.setState((state) => ({
    meals: state.meals.filter((item) => item.id !== targetId),
  }))
  // 이 식사에 붙었던 혈당 판정이 바뀌어 그날을 다시 받음
  if (!meal.pending) void resyncDays([meal.startedAt])
  return true
}

// 날짜들을 하루씩 다시 받음(같은 날은 한 번). 실패하면 그대로
function resyncDays(isoList: string[]) {
  const days = [...new Set(isoList.map((iso) => startOfDay(new Date(iso)).getTime()))]
  return Promise.all(days.map((time) => syncRange(new Date(time), new Date(time)).catch(() => {})))
}

// 지운 식사. 5분 안 되돌리면 기기에만 있던 음식 · 양 · 건너뜀을 다시 붙임
const removedMeals = new Map<string, Meal>()
// 서버가 지운 기록을 되돌려 주는 시간(5분)
const UNDO_MS = 5 * 60 * 1000

// 지운 식사 되돌리기. 서버가 되살린 식사에 기기 정보를 합쳐 다시 넣음
export async function restoreMeal(id: string) {
  const server = await restoreMealApi(id)
  removedMealAt.delete(id)
  const local = removedMeals.get(id)
  removedMeals.delete(id)
  if (!server) return
  useGlucoseStore.setState((state) => ({
    meals: [...state.meals.filter((item) => item.id !== id), mergeServerMeal(server, local)].sort(
      (a, b) => toTime(a.startedAt) - toTime(b.startedAt),
    ),
  }))
}

// 서버에서 지운 뒤 기기에서도 뺌. 이미 지운 혈당(404)이면 기기에서만 빼고 'gone'
export async function removeRecord(pendingOrServerId: string): Promise<'removed' | 'gone'> {
  const id = await settlePendingReading(pendingOrServerId)
  // 아직 못 보낸 혈당은 기기에서만 지움. 지운 목록에 남겨 되돌릴 수 있게
  if (id === null) {
    const { records, deleteRecord } = useGlucoseStore.getState()
    const sendTried = records.find((record) => record.id === pendingOrServerId)?.sendTried
    deleteRecord(pendingOrServerId)
    // 앞서 서버에 닿았을 수 있으면 연결된 뒤 서버에서도 지움
    if (sendTried) {
      useGlucoseStore.setState((state) => ({
        deletedRecords: state.deletedRecords.map((record) =>
          record.id === pendingOrServerId ? { ...record, deletePending: true } : record,
        ),
      }))
    }
    return 'removed'
  }
  try {
    await deleteReading(id)
  } catch (error) {
    if (getErrorCode(error) !== 'READING_40401') throw error
    dropRecord(id)
    return 'gone'
  }
  removedRecordAt.set(id, Date.now())
  useGlucoseStore.getState().deleteRecord(id)
  return 'removed'
}

// 지운 혈당 되돌리기. 서버 기록으로 다시 넣고 처음 값 · 끼니 연결은 지우기 전 기기 값 유지
export async function restoreRecord(pendingOrServerId: string) {
  const id = registeredReadingIds.get(pendingOrServerId) ?? pendingOrServerId
  const local = useGlucoseStore.getState().deletedRecords.find((record) => record.id === id)
  // 기기에서만 지운 혈당은 기기에서만 되살림. 다시 연결되면 보내짐
  if (local?.pending) {
    const record: GlucoseRecord = { ...local }
    delete (record as { deletedAt?: string }).deletedAt
    delete (record as { deletePending?: boolean }).deletePending
    useGlucoseStore.setState((state) => ({
      records: [...state.records, record],
      deletedRecords: state.deletedRecords.filter((item) => item.id !== id),
    }))
    return
  }
  const saved = await restoreReading(id)
  removedRecordAt.delete(id)
  useGlucoseStore.setState((state) => {
    const before = state.deletedRecords.find((record) => record.id === id)
    const record = {
      ...before,
      ...saved,
      mealId: saved.mealId ?? before?.mealId,
      mealType: saved.mealType ?? before?.mealType,
    }
    delete (record as { deletedAt?: string }).deletedAt
    return {
      records: [...state.records.filter((item) => item.id !== id), record].sort(
        (a, b) => toTime(a.measuredAt) - toTime(b.measuredAt),
      ),
      deletedRecords: state.deletedRecords.filter((item) => item.id !== id),
    }
  })
}

// 기간 골라 지우기. 서버에서 지운 뒤 기기의 그 기간 혈당 · 식사 · 인슐린도 뺌(못 보낸 식사 포함)
export async function removeRecordsRange(from: Date, to: Date) {
  const result = await deleteRecordsRange(from, to)
  // 서버가 지운 한국 날짜 경계대로 기기에서도 뺌
  const start = toServerDayStart(from).getTime()
  const end = toServerDayStart(addDays(to, 1)).getTime()
  const inRange = (iso: string) => {
    const time = toTime(iso)
    return time >= start && time < end
  }
  useGlucoseStore.setState((state) => ({
    meals: state.meals.filter((meal) => !inRange(meal.startedAt)),
    records: state.records.filter((record) => !inRange(record.measuredAt)),
    insulins: state.insulins.filter((insulin) => !inRange(insulin.takenAt)),
  }))
  return result
}

// 이번 끼니는 건너뛸게요. 기기에 먼저 남기고 서버에 저장(measured: 이미 잼 · later: 다음 동기화 때)
export async function saveSkipMeal(mealId: string): Promise<'saved' | 'measured' | 'later'> {
  useGlucoseStore.getState().skipMeal(mealId)
  const meal = useGlucoseStore.getState().meals.find((item) => item.id === mealId)
  if (!meal || meal.pending) return 'later'
  return sendSkip(mealId)
}

// 건너뛰기 보내기. 실패하면 skipPending으로 두고, 이미 쟀다고(409) 하면 건너뜀을 되돌림
async function sendSkip(mealId: string): Promise<'saved' | 'measured' | 'later'> {
  const patch = (changes: Partial<Meal>) =>
    useGlucoseStore.setState((state) => ({
      meals: state.meals.map((item) => (item.id === mealId ? { ...item, ...changes } : item)),
    }))
  try {
    await skipMealMeasure(mealId)
    patch({ skipPending: undefined })
    return 'saved'
  } catch (error) {
    if (getErrorCode(error) === 'MEAL_40905') {
      patch({ skipped: false, skipPending: undefined })
      return 'measured'
    }
    patch({ skipPending: true })
    return 'later'
  }
}

// from~to(오늘까지)를 31일씩 차례로 서버와 맞춤. 지난 날짜 기준으로 서버가 다시 판정한 뒤 등. 실패한 구간은 건너뜀
export async function syncLongRange(from: Date, to: Date) {
  const end = startOfDay(to)
  for (let chunk = startOfDay(from); chunk <= end; chunk = addDays(chunk, RANGE_MAX_DAYS)) {
    const chunkEnd = addDays(chunk, RANGE_MAX_DAYS - 1)
    await syncRange(chunk, chunkEnd < end ? chunkEnd : end).catch(() => {})
  }
}
