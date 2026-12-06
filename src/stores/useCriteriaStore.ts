import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  createCriteria,
  FIRST_APPLIED_FROM,
  getCriteriaHistory,
  type CriteriaInput,
} from '@/api/criteria'
import { INITIAL_CRITERIA } from '@/mocks/user'
import type { Criteria } from '@/types/criteria'
import { isSameDay, startOfDay } from '@/utils/date'

type CriteriaState = {
  // 오래된 순. 마지막이 지금 기준
  versions: Criteria[]
  // appliedAt: 서버가 정한 적용 시각. 없으면 기기 시각으로 같은 규칙 적용
  addCriteria: (
    criteria: Omit<Criteria, 'version' | 'appliedFrom'>,
    now?: Date,
    appliedAt?: string | null,
  ) => void
  // 첫 진입 설정에서 받은 값으로 1번 기준부터 다시 시작
  startCriteria: (
    criteria: Omit<Criteria, 'version' | 'appliedFrom'>,
    effectiveAt?: string | null,
  ) => void
  // 서버 이력으로 통째로 바꿈
  setVersions: (versions: Criteria[]) => void
}

// 서버와 같은 규칙: 오늘 적용이면 지금 시각(분 단위), 지난 날짜면 그날 0시
function toAppliedFrom(date: Date) {
  const now = new Date()
  if (!isSameDay(date, now)) return startOfDay(date).toISOString()
  now.setSeconds(0, 0)
  return now.toISOString()
}

// 서버 기준을 기기에도 남겨 오프라인·앱 첫 화면에서 바로 씀
export const useCriteriaStore = create<CriteriaState>()(
  persist(
    (set) => ({
      versions: [{ ...INITIAL_CRITERIA, appliedFrom: FIRST_APPLIED_FROM }],
      addCriteria: (criteria, now = new Date(), appliedAt) =>
        set((state) => {
          const appliedFrom = appliedAt ?? toAppliedFrom(now)
          // 적용 시각이 같을 때만 덮어씀. 같은 날 다른 시각이면 새 버전으로 쌓음
          const previous = state.versions.filter((item) => item.appliedFrom !== appliedFrom)
          // 지난 날짜(0시)가 같은 날 나중 시각 기준보다 앞설 수 있어 적용 시각 순으로 다시 세움
          const versions = [...previous, { ...criteria, version: 0, appliedFrom }]
            .sort((a, b) => a.appliedFrom.localeCompare(b.appliedFrom))
            .map((item, index) => ({ ...item, version: index + 1 }))
          return { versions }
        }),
      startCriteria: (criteria, effectiveAt) =>
        set({
          versions: [
            {
              ...criteria,
              version: 1,
              appliedFrom: FIRST_APPLIED_FROM,
              effectiveAt: effectiveAt ?? undefined,
            },
          ],
        }),
      setVersions: (versions) => set({ versions }),
    }),
    { name: 'dangdang-criteria' },
  ),
)

// 서버에 기준이 있으면 그걸로. 아직 없으면(첫 진입 설정 전) 기기 값 유지
export async function syncCriteria() {
  const history = await getCriteriaHistory()
  if (history.versions.length > 0) useCriteriaStore.getState().setVersions(history.versions)
  return history
}

// 서버에 저장한 뒤 화면에 바로 반영. 서버 id는 이력을 다시 받아 채움
// effectiveFrom: 진료일처럼 지난 날부터 적용. 없으면 지금부터
export async function saveCriteria(criteria: CriteriaInput, effectiveFrom?: Date) {
  const appliedAt = await createCriteria(criteria, effectiveFrom)
  useCriteriaStore.getState().addCriteria(criteria, effectiveFrom, appliedAt)
  // 동기화가 끝나야 다음 저장이 이 응답에 덮이지 않음. 실패해도 저장은 된 것
  await syncCriteria().catch(() => {})
}

// 첫 진입 설정. 1번 기준부터 다시 시작
export async function saveFirstCriteria(criteria: CriteriaInput) {
  const effectiveAt = await createCriteria(criteria)
  useCriteriaStore.getState().startCriteria(criteria, effectiveAt)
  syncCriteria().catch(() => {})
}
