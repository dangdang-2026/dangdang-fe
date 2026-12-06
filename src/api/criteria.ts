import { apiClient, type BaseResponse } from '@/api/axios'
import type { Criteria, MeasureSlotKey } from '@/types/criteria'
import { MEASURE_SLOT_ORDER } from '@/utils/criteria'
import { toDateKey } from '@/utils/date'

// 백엔드 MeasureSlot
type ServerMeasureSlot = 'FASTING' | 'BREAKFAST_AFTER' | 'LUNCH_AFTER' | 'DINNER_AFTER' | 'BEDTIME'

// 백엔드 CriteriaVersionResponse
type CriteriaVersionResponse = {
  criteriaVersionId: number
  postMealMinutes: number | null
  measureSlots: ServerMeasureSlot[] | null
  fastingTarget: number | null
  postMealTarget: number | null
  sourceNote: string | null
  // 한국 날짜 yyyy-MM-dd
  effectiveFrom: string
  // 적용 시작 시각. 오늘 적용이면 등록한 시각(분 단위), 아니면 그날 0시. 서버 배포 전엔 없음
  effectiveAt?: string
  createdAt: string
}

const SLOT_FROM_SERVER: Record<ServerMeasureSlot, MeasureSlotKey> = {
  FASTING: 'fasting',
  BREAKFAST_AFTER: 'breakfast',
  LUNCH_AFTER: 'lunch',
  DINNER_AFTER: 'dinner',
  BEDTIME: 'bedtime',
}

const SLOT_TO_SERVER: Record<MeasureSlotKey, ServerMeasureSlot> = {
  fasting: 'FASTING',
  breakfast: 'BREAKFAST_AFTER',
  lunch: 'LUNCH_AFTER',
  dinner: 'DINNER_AFTER',
  bedtime: 'BEDTIME',
}

// 저장할 때 넘기는 값. 순번·적용일은 서버·스토어가 정함
export type CriteriaInput = Omit<Criteria, 'id' | 'version' | 'appliedFrom' | 'effectiveAt'>

// 첫 버전은 아주 옛날부터 적용해 이전 기록도 비교되게 (useCriteriaStore와 같은 값)
export const FIRST_APPLIED_FROM = new Date(2000, 0, 1).toISOString()

// yyyy-MM-dd를 그 날 0시(기기 시간)로
function toAppliedFrom(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toISOString()
}

// 적용 시작 시각. effectiveAt이 없으면(서버 배포 전) 그날 0시
function toAppliedAt(item: CriteriaVersionResponse) {
  return item.effectiveAt
    ? new Date(item.effectiveAt).toISOString()
    : toAppliedFrom(item.effectiveFrom)
}

// 서버는 최신 먼저 → 프론트는 오래된 순. 적용 시각이 같으면 나중 것만 (서버 적용 규칙과 같음)
function toCriteriaVersions(items: CriteriaVersionResponse[]): Criteria[] {
  const latestPerTime = items.filter(
    (item, index) => items.findIndex((other) => toAppliedAt(other) === toAppliedAt(item)) === index,
  )
  // 응답 순서와 상관없이 적용 시각 순. 같은 시각은 응답 순서 유지
  const ordered = latestPerTime
    .reverse()
    .sort((a, b) => toAppliedAt(a).localeCompare(toAppliedAt(b)))
  return ordered.map((item, index) => {
    const slots = (item.measureSlots ?? []).map((slot) => SLOT_FROM_SERVER[slot])
    return {
      id: item.criteriaVersionId,
      // 화면의 v1·v2는 순번이라 서버 id 대신 차례로 매김
      version: index + 1,
      appliedFrom: index === 0 ? FIRST_APPLIED_FROM : toAppliedAt(item),
      effectiveAt: toAppliedAt(item),
      source: item.sourceNote ?? '',
      postMealHours: item.postMealMinutes === null ? null : item.postMealMinutes / 60,
      measureSlots: MEASURE_SLOT_ORDER.filter((key) => slots.includes(key)),
      targets: { fasting: item.fastingTarget, postMeal: item.postMealTarget },
    }
  })
}

// 내 기준 전부와 처음 적은 시각. 한 번도 안 적었으면 빈 배열 · null
export async function getCriteriaHistory() {
  const { data } =
    await apiClient.get<BaseResponse<CriteriaVersionResponse[]>>('/criteria-versions')
  const items = data.data ?? []
  return { versions: toCriteriaVersions(items), startedAt: items.at(-1)?.createdAt ?? null }
}

// 새 기준 등록. 서버는 덮어쓰지 않고 새 줄로 쌓음. 적용일을 안 주면 오늘
// 서버가 정한 적용 시각을 돌려줌. 서버 배포 전이면 null
export async function createCriteria(criteria: CriteriaInput, effectiveFrom?: Date) {
  const { data } = await apiClient.post<BaseResponse<CriteriaVersionResponse>>(
    '/criteria-versions',
    {
      postMealMinutes:
        criteria.postMealHours === null ? null : Math.round(criteria.postMealHours * 60),
      measureSlots: criteria.measureSlots.map((key) => SLOT_TO_SERVER[key]),
      fastingTarget: criteria.targets.fasting,
      postMealTarget: criteria.targets.postMeal,
      sourceNote: criteria.source,
      effectiveFrom: effectiveFrom ? toDateKey(effectiveFrom) : undefined,
    },
  )
  return data.data?.effectiveAt ? new Date(data.data.effectiveAt).toISOString() : null
}
