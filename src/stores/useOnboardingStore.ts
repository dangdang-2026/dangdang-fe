import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MeasureSlotKey } from '@/types/criteria'

// ai: [선택] AI 기능 · 해외 전송(미국 OpenAI)
export type AgreementKey = 'age' | 'terms' | 'privacy' | 'sensitive' | 'ai' | 'marketing'

export const REQUIRED_AGREEMENTS: AgreementKey[] = ['age', 'terms', 'privacy', 'sensitive']

// 단계 사이에 들고 다니는 답. 마치면 프로필·병원 기준으로 옮김
export type OnboardingAnswers = {
  agreements: AgreementKey[]
  // 식후 측정 시점. 아직 모르면 null, 안 고르면 undefined
  postMealHours: number | null | undefined
  measureSlots: MeasureSlotKey[]
  // 목표 혈당(mg/dL 미만). 안 적으면 null이라 리포트에서 비교하지 않음
  targets: { fasting: number | null; postMeal: number | null }
  // YYYY-MM-DD. 나중에 적으면 null
  dueDate: string | null
  // 이 가입에서 서버에 저장된 AI · 해외 전송 동의. 뺄 때 거부 저장이 성공해야 false
  aiSaved?: boolean
}

type OnboardingState = OnboardingAnswers & {
  // 첫 진입 설정을 마쳤는지. 안 마쳤으면 앱을 열 때 온보딩으로
  completed: boolean
  // 설정을 마친 시각. 달력에서 이 날 전은 흐리게
  completedAt: string | null
  setAnswers: (changes: Partial<OnboardingAnswers>) => void
  // 다른 기기에서 마친 계정은 서버에 기준을 처음 적은 시각으로
  complete: (completedAt?: string) => void
  // 다른 계정의 설정이 남지 않게 처음 상태로
  reset: () => void
}

const INITIAL: OnboardingAnswers & Pick<OnboardingState, 'completed' | 'completedAt'> = {
  completed: false,
  completedAt: null,
  agreements: [],
  postMealHours: undefined,
  measureSlots: [],
  targets: { fasting: null, postMeal: null },
  dueDate: null,
  // 처음 상태로 되돌릴 때 앞 계정의 약관 저장 표시가 남지 않게
  aiSaved: undefined,
}

// 약관 외 첫 진입 설정은 서버 연동 전까지 기기에 저장
export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      ...INITIAL,
      setAnswers: (changes) => set(changes),
      complete: (completedAt = new Date().toISOString()) => set({ completed: true, completedAt }),
      reset: () => set(INITIAL),
    }),
    {
      name: 'dangdang-onboarding',
      version: 1,
      // v0은 1시간·4끼가 미리 골라져 저장됐으므로 안 마친 답은 비움
      migrate: (persisted, version) => {
        const state = persisted as OnboardingState
        if (version === 0 && !state.completed) {
          return { ...state, postMealHours: undefined, measureSlots: [] }
        }
        return state
      },
    },
  ),
)
