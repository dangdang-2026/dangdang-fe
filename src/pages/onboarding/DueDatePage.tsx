import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { saveDueDate } from '@/api/me'
import iconCalendar from '@/assets/icons/calendar.svg'
import iconCheckGreen from '@/assets/icons/community/check-green.svg'
import Toast from '@/components/common/Toast'
import ProfileDateSheet from '@/components/my/ProfileDateSheet'
import OnboardingHeader from '@/components/onboarding/OnboardingHeader'
import { ROUTES } from '@/constants/routes'
import { needsHomeScreenGuide } from '@/utils/device'
import { useGoBack } from '@/hooks/useGoBack'
import { useCriteria } from '@/hooks/useCriteria'
import { saveCriteria, saveFirstCriteria, useCriteriaStore } from '@/stores/useCriteriaStore'
import { useOnboardingStore } from '@/stores/useOnboardingStore'
import { useProfileStore } from '@/stores/useProfileStore'
import { getCurrentCriteria } from '@/utils/criteria'
import { parseDateKey, startOfDay, toDateKey } from '@/utils/date'
import { formatPregnancyAge } from '@/utils/pregnancy'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// 예: 2027년 1월 18일 (월)
const formatFullDate = (date: Date) =>
  `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`

// Figma A-03 출산 예정일(선택). 마치면 프로필·병원 기준을 만들고 가이드 투어로
function DueDatePage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.ONBOARDING_SLOTS)
  const answers = useOnboardingStore()
  const criteria = useCriteria()
  const updateProfile = useProfileStore((state) => state.updateProfile)
  const [dueDate, setDueDate] = useState(answers.dueDate)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const today = startOfDay(new Date())
  const date = parseDateKey(dueDate)
  const pregnancyLabel = formatPregnancyAge(dueDate, today)

  // 목표는 재는 때 화면에서 받은 값으로. 안 적었으면 null이라 비교하지 않고, 진료 후 기준 바꾸기에서 적음
  const finish = async (finalDueDate: string | null) => {
    if (saving) return
    setSaving(true)
    try {
      // 예정일 먼저. 기준까지 저장한 뒤 실패하면 다시 눌렀을 때 기준이 두 번 생김
      if (finalDueDate) await saveDueDate(finalDueDate)
    } catch {
      setToast('출산 예정일을 저장하지 못했어요. 잠시 후 다시 시도해 주세요')
      setSaving(false)
      return
    }
    // 홈 화면 안내에서 뒤로 와 다시 끝내면 첫 기준을 또 만들지 않음. 측정 시간 · 재는 때를 바꿨으면 그것만 새 기준으로
    if (answers.completed) {
      const postMealHours = answers.postMealHours ?? null
      const changed =
        postMealHours !== criteria.postMealHours ||
        answers.measureSlots.join() !== criteria.measureSlots.join()
      try {
        if (changed) {
          await saveCriteria({
            source: '첫 진입 때 입력',
            postMealHours,
            measureSlots: answers.measureSlots,
            // 기다리는 사이 바뀌었을 수 있어 저장 직전 기준의 목표로
            targets:
              getCurrentCriteria(useCriteriaStore.getState().versions)?.targets ?? criteria.targets,
          })
        }
      } catch {
        setToast('기준을 저장하지 못했어요. 잠시 후 다시 시도해 주세요')
        return
      } finally {
        setSaving(false)
      }
      // 건너뛰면 서버에 남은 예정일 그대로. 기기도 지우지 않음
      const keptDueDate = finalDueDate ?? answers.dueDate
      updateProfile({ dueDate: keptDueDate })
      answers.setAnswers({ dueDate: keptDueDate })
      navigate(needsHomeScreenGuide() ? ROUTES.ONBOARDING_HOME_SCREEN : ROUTES.ONBOARDING_TOUR)
      return
    }
    try {
      await saveFirstCriteria({
        source: '첫 진입 때 입력',
        postMealHours: answers.postMealHours ?? null,
        measureSlots: answers.measureSlots,
        // 재는 때 화면에서 적은 목표. 안 적었으면 null이라 비교하지 않음
        targets: answers.targets,
      })
    } catch {
      setToast('기준을 저장하지 못했어요. 잠시 후 다시 시도해 주세요')
      return
    } finally {
      setSaving(false)
    }
    updateProfile({ dueDate: finalDueDate })
    answers.setAnswers({ dueDate: finalDueDate })
    answers.complete()
    // 아이폰은 홈 화면 앱에서만 알림이 와서 투어 전에 홈 화면 추가 안내. 안내에서 뒤로 오면 예정일로(대체하지 않음)
    if (needsHomeScreenGuide()) navigate(ROUTES.ONBOARDING_HOME_SCREEN)
    else navigate(ROUTES.ONBOARDING_TOUR, { replace: true })
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      <OnboardingHeader step={2} onBack={goBack} />

      <div className="mt-4.5 flex flex-col gap-6">
        <h1 className="text-title-2 text-grey-900">
          출산 예정일을
          <br />
          알려 주세요
        </h1>
        <p className="text-grey-500 text-sm leading-normal">
          임신 주수를 보여 드리고, 출산 뒤 산후 모드로 넘어갈 때 써요.
        </p>
      </div>

      <button
        type="button"
        className={`mt-6 flex h-13 items-center gap-2 rounded-xl border-2 px-4 text-left text-base leading-snug font-medium ${
          date ? 'border-primary text-grey-900' : 'border-grey-200 text-grey-400'
        }`}
        onClick={() => setSheetOpen(true)}
      >
        <img src={iconCalendar} alt="" width={20} height={20} />
        {date ? formatFullDate(date) : '날짜 고르기'}
      </button>
      {pregnancyLabel && (
        <p className="text-t7 text-grey-800 mt-3 flex items-center gap-1.5 font-medium">
          <img src={iconCheckGreen} alt="" width={14} height={14} />
          오늘은 {pregnancyLabel}이에요
        </p>
      )}
      <p className="text-grey-500 mt-6 text-xs leading-normal">
        아직 모르면 건너뛰어도 돼요. 마이 › 내 정보에서 언제든 적을 수 있어요.
      </p>

      <div className="mt-auto flex flex-col gap-4">
        <button
          type="button"
          className="text-grey-500 self-center text-sm leading-snug font-medium underline"
          onClick={() => void finish(null)}
        >
          나중에 적을게요
        </button>
        <button
          type="button"
          disabled={!date}
          className="text-subtitle-1 disabled:bg-grey-100 disabled:text-grey-400 bg-primary h-14 rounded-xl leading-none text-white"
          onClick={() => void finish(dueDate)}
        >
          이 날짜로 시작하기
        </button>
      </div>

      {sheetOpen && (
        <ProfileDateSheet
          title="출산 예정일"
          description="병원에서 들은 날짜를 골라 주세요."
          submitLabel="이 날로 할게요"
          initialDate={date}
          today={today}
          pick="future"
          onSave={(picked) => {
            setDueDate(toDateKey(picked))
            setSheetOpen(false)
          }}
          onClose={() => setSheetOpen(false)}
        />
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default DueDatePage
