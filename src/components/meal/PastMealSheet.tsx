import { useState } from 'react'
import BottomSheet from '@/components/common/BottomSheet'
import TimeWheelSheet from '@/components/common/TimeWheelSheet'
import Toast from '@/components/common/Toast'
import { MEAL_LABEL, MEAL_ORDER } from '@/constants/glucose'
import type { MealType } from '@/types/glucose'
import { formatTime, isSameDay } from '@/utils/date'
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
  // 자정을 넘겨 전날 밤 식사를 적으면 시각 앞에 어제 표시
  const isYesterday = !isSameDay(startedAt, now)

  // 고른 끼니와 시각대가 다르면 토스트로 알림(막지는 않음). 다시 맞으면 경고를 지움
  const warnMismatch = (nextType: PastType, at: Date) => {
    setToast(mealTimeWarning(nextType, at))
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
        <span className="text-grey-900 text-base font-bold">
          {isYesterday ? `어제 ${formatTime(startedAt)}` : formatTime(startedAt)}
        </span>
      </button>

      <button
        type="button"
        className="bg-primary rounded-key h-14 text-base font-bold text-white"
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
            // 화면의 now는 15초마다 갱신이라 고른 순간 시각으로 비교(지금 분을 골라도 어제로 안 넘어가게)
            const current = new Date()
            const picked = new Date(current)
            picked.setHours(hours, minutes, 0, 0)
            // 지금보다 뒤 시각은 자정을 넘긴 전날 밤 식사로(인슐린 · 혈당 시각 고르기와 같게)
            if (picked > current) picked.setDate(picked.getDate() - 1)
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
