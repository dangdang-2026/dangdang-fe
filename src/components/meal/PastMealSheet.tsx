import { useState } from 'react'
import BottomSheet from '@/components/common/BottomSheet'
import TimeWheelSheet from '@/components/common/TimeWheelSheet'
import Toast from '@/components/common/Toast'
import { MEAL_LABEL, MEAL_ORDER } from '@/constants/glucose'
import type { MealType } from '@/types/glucose'
import { formatTime } from '@/utils/date'
import { mealTimeWarning } from '@/utils/glucose'

type PastType = Exclude<MealType, 'snack'>

type PastMealSheetProps = {
  // 현재 시각 기준 기본 끼니
  defaultType: PastType
  now: Date
  onConfirm: (type: PastType, startedAt: Date) => void
  onClose: () => void
}

// 까먹고 뒤늦게 적는 식사: 끼니 고르고 먹은 시각 정한 뒤 음식 입력으로
function PastMealSheet({ defaultType, now, onConfirm, onClose }: PastMealSheetProps) {
  const [type, setType] = useState<PastType>(defaultType)
  const [startedAt, setStartedAt] = useState(now)
  const [timeOpen, setTimeOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // 지금보다 늦은 시각은 못 고름(식후 측정 시각이 꼬이지 않게)
  const future = startedAt.getTime() > now.getTime()

  // 고른 끼니와 시각대가 다르면 토스트로 알림(막지는 않음)
  const warnMismatch = (nextType: PastType, at: Date) => {
    const warning = mealTimeWarning(nextType, at)
    if (warning) setToast(warning)
  }

  return (
    <BottomSheet label="식사 입력" onClose={onClose}>
      <div className="flex flex-col gap-1">
        <h2 className="text-t4 text-grey-900">어떤 식사였어요?</h2>
        <p className="text-t6 text-grey-700">까먹고 지나간 식사도 시각을 정해 적을 수 있어요</p>
      </div>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="끼니">
        {MEAL_ORDER.map((key) => {
          const selected = key === type
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`h-11 rounded-xl text-sm font-medium ${
                selected ? 'bg-grey-900 text-white' : 'bg-grey-100 text-grey-700'
              }`}
              onClick={() => {
                setType(key)
                warnMismatch(key, startedAt)
              }}
            >
              {MEAL_LABEL[key]}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        className="border-grey-200 flex h-14 items-center justify-between rounded-xl border bg-white px-4"
        onClick={() => setTimeOpen(true)}
      >
        <span className="text-grey-700 text-sm font-medium">먹은 시각</span>
        <span className="text-grey-900 text-base font-bold">{formatTime(startedAt)}</span>
      </button>
      {future && (
        <p className="text-sm leading-normal font-medium text-red-500">
          지금보다 늦은 시각은 고를 수 없어요
        </p>
      )}

      <button
        type="button"
        disabled={future}
        className="bg-primary disabled:bg-grey-100 disabled:text-grey-400 rounded-key h-14 text-base font-bold text-white"
        onClick={() => onConfirm(type, startedAt)}
      >
        다음
      </button>

      {timeOpen && (
        <TimeWheelSheet
          title="먹은 시각"
          value={formatTime(startedAt)}
          onDone={(time) => {
            const [hours, minutes] = time.split(':').map(Number)
            const picked = new Date(now)
            picked.setHours(hours, minutes, 0, 0)
            setStartedAt(picked)
            setTimeOpen(false)
            warnMismatch(type, picked)
          }}
          onClose={() => setTimeOpen(false)}
        />
      )}
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </BottomSheet>
  )
}

export default PastMealSheet
