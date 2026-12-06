import type { Targets } from '@/utils/glucose'

// 병원에서 재라고 한 때
export type MeasureSlotKey = 'fasting' | 'breakfast' | 'lunch' | 'dinner' | 'bedtime'

// 병원 기준 한 버전. 바꿀 때마다 새 버전을 쌓고 지난 기록은 그때 버전으로 봄
export type Criteria = {
  // 서버 criteriaVersionId. 서버에서 받기 전(기기에만 있는 기준)엔 없음
  id?: number
  version: number
  // 이 시각부터 적용. 오늘 바꾸면 바꾼 시각(분 단위), 지난 날짜면 그날 0시
  appliedFrom: string
  // 서버가 정한 실제 적용 시각. 첫 버전은 appliedFrom을 옛날로 둬서 따로 보관
  effectiveAt?: string
  // 예: 진료 후 직접 입력
  source: string
  // 식후 측정 시점(시간). 모르면 null
  postMealHours: number | null
  measureSlots: MeasureSlotKey[]
  // 목표(mg/dL 미만). 비우면 비교 안 함
  targets: Targets
}

// 진료 후 메모 정리에서 체크한 값. 기준 바꾸기 화면을 이 값으로 채워 열기
export type CriteriaPrefill = {
  measureSlots?: MeasureSlotKey[]
  postMealHours?: number
  fasting?: number
  postMeal?: number
}
