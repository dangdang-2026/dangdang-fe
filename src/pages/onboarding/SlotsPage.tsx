import { useState } from 'react'
import { useNavigate } from 'react-router'
import FastingTimeRow from '@/components/criteria/FastingTimeRow'
import TargetField from '@/components/criteria/TargetField'
import OnboardingHeader from '@/components/onboarding/OnboardingHeader'
import FoodChip from '@/components/meal/FoodChip'
import { GLUCOSE_MAX, GLUCOSE_MIN } from '@/constants/glucose'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useOnboardingStore } from '@/stores/useOnboardingStore'
import type { MeasureSlotKey } from '@/types/criteria'
import {
  formatDuration,
  isValidTarget,
  MEASURE_SLOT_LABEL,
  MEASURE_SLOT_ORDER,
  toTarget,
} from '@/utils/criteria'

// Figma A-02b 재는 때(병원에서 들은 것만) · A-02d 공복 알림 시각
function SlotsPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.ONBOARDING_TIMING)
  const saved = useOnboardingStore((state) => state.measureSlots)
  const savedTargets = useOnboardingStore((state) => state.targets)
  const postMealHours = useOnboardingStore((state) => state.postMealHours)
  const setAnswers = useOnboardingStore((state) => state.setAnswers)
  const [slots, setSlots] = useState<MeasureSlotKey[]>(saved)
  const [fasting, setFasting] = useState(String(savedTargets.fasting ?? ''))
  const [postMeal, setPostMeal] = useState(String(savedTargets.postMeal ?? ''))

  const toggle = (key: MeasureSlotKey) =>
    setSlots((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))

  // 목표는 비워 둬도 됨(비교 안 함). 적었으면 20~600 범위 확인
  const targetsValid = isValidTarget(fasting) && isValidTarget(postMeal)

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      <OnboardingHeader step={1} onBack={goBack} />

      <div className="mt-4.5 flex flex-col gap-6">
        <h1 className="text-title-2 text-grey-900">
          병원에서 언제
          <br />
          재라고 안내받으셨나요?
        </h1>
        <p className="text-grey-500 text-sm leading-normal">
          들은 때만 골라 주세요. 고른 때에만 알림이 와요.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {MEASURE_SLOT_ORDER.map((key) => (
          <FoodChip
            key={key}
            name={MEASURE_SLOT_LABEL[key]}
            selected={slots.includes(key)}
            onClick={() => toggle(key)}
          />
        ))}
      </div>

      {slots.includes('fasting') && (
        <div className="mt-6">
          <FastingTimeRow />
        </div>
      )}

      {slots.includes('fasting') && (
        <p className="text-grey-500 mt-3 text-xs leading-normal">
          공복은 일어나서 먹기 전에 재요.
          <br />
          보통 일어나는 시각에 알려 드릴게요.
        </p>
      )}
      <p className="text-grey-500 mt-6 text-sm leading-normal">
        식후는 식사 시작을 누르면 식후 시간에 맞춰 알려 드려요. 아직 모르면 비워 두세요.
      </p>

      <section className="mt-8 flex flex-col gap-2">
        <h2 className="flex items-center gap-1.5">
          <span className="text-grey-700 text-sm leading-normal font-bold">목표 혈당</span>
          <span className="text-grey-400 text-xs leading-normal font-normal">
            비워 두면 비교하지 않아요
          </span>
        </h2>
        <div className="flex gap-2.5">
          <TargetField label="공복" value={fasting} onChange={setFasting} />
          <TargetField
            label={postMealHours ? `식후 ${formatDuration(postMealHours)}` : '식후'}
            value={postMeal}
            onChange={setPostMeal}
          />
        </div>
        {targetsValid ? (
          <p className="text-grey-500 text-xs leading-normal">
            병원에서 들은 목표가 있으면 적어 주세요. 리포트에서 목표와 비교해 드려요.
          </p>
        ) : (
          <p className="text-t7 text-red-500">
            {GLUCOSE_MIN}~{GLUCOSE_MAX} 사이 숫자인지 확인해 주세요
          </p>
        )}
      </section>

      <button
        type="button"
        disabled={!targetsValid}
        className="text-subtitle-1 disabled:bg-grey-100 disabled:text-grey-400 bg-primary mt-8 h-14 rounded-xl leading-none text-white"
        onClick={() => {
          setAnswers({
            measureSlots: MEASURE_SLOT_ORDER.filter((key) => slots.includes(key)),
            targets: { fasting: toTarget(fasting), postMeal: toTarget(postMeal) },
          })
          navigate(ROUTES.ONBOARDING_DUE_DATE)
        }}
      >
        다음
      </button>
    </main>
  )
}

export default SlotsPage
