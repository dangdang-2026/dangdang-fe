import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import iconChevronSm from '@/assets/icons/chevron-sm.svg'
import SubPageHeader from '@/components/common/SubPageHeader'
import ConfirmDialog from '@/components/common/ConfirmDialog'
import ConfirmSheet from '@/components/common/ConfirmSheet'
import Toast from '@/components/common/Toast'
import PostMealTimeSegment from '@/components/criteria/PostMealTimeSegment'
import TargetField from '@/components/criteria/TargetField'
import FoodChip from '@/components/meal/FoodChip'
import ProfileDateSheet from '@/components/my/ProfileDateSheet'
import { GLUCOSE_MAX, GLUCOSE_MIN } from '@/constants/glucose'
import { ROUTES } from '@/constants/routes'
import { useCriteria } from '@/hooks/useCriteria'
import { useGoBack } from '@/hooks/useGoBack'
import { saveCriteria } from '@/stores/useCriteriaStore'
import { syncLongRange } from '@/stores/useGlucoseStore'
import { useOnboardingStore } from '@/stores/useOnboardingStore'
import { useVisitStore } from '@/stores/useVisitStore'
import type { CriteriaPrefill, MeasureSlotKey } from '@/types/criteria'
import {
  MEASURE_SLOT_LABEL,
  MEASURE_SLOT_ORDER,
  diffCriteria,
  formatDuration,
  isValidTarget,
  toTarget,
} from '@/utils/criteria'
import { addDays, formatMonthDay, startOfDay } from '@/utils/date'

// 병원에서 흔히 듣는 목표 범위. 밖이면 한 번 더 확인
const USUAL_MIN = 60
const USUAL_MAX = 200
const isUnusual = (value: number | null) =>
  value !== null && (value < USUAL_MIN || value > USUAL_MAX)

// Figma C-09 진료 후 기준 반영. 적용일(기본 오늘)부터 새 버전으로
function CriteriaPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.VISIT)
  const current = useCriteria()
  const completedAt = useOnboardingStore((state) => state.completedAt)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(false)
  const closeToast = useCallback(() => setToast(false), [])
  const today = startOfDay(new Date())
  // 적용일 하한: 지금 기준 시작일보다 앞서면 서버 이력(적용일 순)이 꼬임. v1은 기기에선 '처음'이라 서버 적용 시각, 없으면 설정을 마친 날
  const currentAt = new Date(
    current.version === 1
      ? (current.effectiveAt ?? completedAt ?? current.appliedFrom)
      : current.appliedFrom,
  )
  const currentDay = startOfDay(currentAt)
  // 지난 날 중간 시각에 적용된 기준이면 그날 0시는 그 기준보다 앞서 반영이 안 돼서 다음 날부터
  const earliest =
    currentAt > currentDay && currentDay < today ? addDays(currentDay, 1) : currentDay
  const clampDate = (date: Date) => {
    const day = startOfDay(date)
    return day < earliest ? earliest : day > today ? today : day
  }
  // 언제부터 적용할지. 기본은 지난 진료일, 없으면 오늘
  const nextVisitAt = useVisitStore((state) => state.nextVisitAt)
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    clampDate(nextVisitAt && new Date(nextVisitAt) <= new Date() ? new Date(nextVisitAt) : today),
  )
  // 화면에 있는 동안 기준이 바뀌어 하한이 올라가도 표시·저장이 같은 날짜를 쓰게
  const applyFrom = clampDate(effectiveFrom)
  const [pickingDate, setPickingDate] = useState(false)
  const [confirmUnusual, setConfirmUnusual] = useState(false)
  // 바꾼 게 있는데 그냥 나가면 입력값이 날아가서, 커뮤니티 글쓰기처럼 한 번 확인
  const [leaving, setLeaving] = useState(false)
  // 진료 후 메모 정리에서 왔으면 체크한 값으로 채움
  const prefill = (useLocation().state as { prefill?: CriteriaPrefill } | null)?.prefill ?? {}
  // 모름(null)이면 모름 그대로 두고 고를 때만 바꿈
  const [hours, setHours] = useState<number | null>(prefill.postMealHours ?? current.postMealHours)
  const [slots, setSlots] = useState<MeasureSlotKey[]>(prefill.measureSlots ?? current.measureSlots)
  const [fasting, setFasting] = useState(String(prefill.fasting ?? current.targets.fasting ?? ''))
  const [postMeal, setPostMeal] = useState(
    String(prefill.postMeal ?? current.targets.postMeal ?? ''),
  )

  const draft = {
    postMealHours: hours,
    measureSlots: MEASURE_SLOT_ORDER.filter((key) => slots.includes(key)),
    targets: { fasting: toTarget(fasting), postMeal: toTarget(postMeal) },
  }
  const changes = diffCriteria(current, draft)
  const isValid = isValidTarget(fasting) && isValidTarget(postMeal) && slots.length > 0

  const toggleSlot = (key: MeasureSlotKey) => {
    setSlots((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))
  }

  const unusual = isUnusual(draft.targets.fasting) || isUnusual(draft.targets.postMeal)

  const handleSave = async () => {
    if (saving) return
    // 60~200 밖이면 들은 숫자가 맞는지 한 번 더
    if (unusual && !confirmUnusual) {
      setConfirmUnusual(true)
      return
    }
    setConfirmUnusual(false)
    setSaving(true)
    try {
      // 오늘이어도 같은 날을 보냄
      const appliedFrom = applyFrom
      await saveCriteria({ ...draft, source: '진료 후 직접 입력' }, appliedFrom)
      // 지난 날짜부터면 서버가 그날부터 잰 기록을 새 기준으로 다시 판정해서, 그 기간 판정을 다시 받음
      if (appliedFrom < today) void syncLongRange(appliedFrom, today)
    } catch {
      setToast(true)
      return
    } finally {
      setSaving(false)
    }
    // 저장 뒤 이력에서 새 기준 확인
    navigate(ROUTES.VISIT_CRITERIA_HISTORY, { replace: true, state: { saved: true } })
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white px-5 pt-2 pb-30">
      <SubPageHeader
        title="기준 바꾸기"
        onBack={() => (changes.length > 0 ? setLeaving(true) : goBack())}
      />

      <div className="mt-3 flex flex-col gap-1.5">
        <h2 className="text-title-2 text-grey-900">
          진료에서 새 기준을
          <br />
          들으셨나요?
        </h2>
        <p className="text-grey-500 text-sm leading-normal">진료에서 들은 그대로 적어 주세요.</p>
      </div>

      <div className="mt-7 flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <h3 className="text-grey-700 text-sm leading-normal font-bold">측정 시점</h3>
          <PostMealTimeSegment value={hours} onChange={setHours} />
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-grey-700 text-sm leading-normal font-bold">재는 때</h3>
          <div className="flex flex-wrap gap-2">
            {MEASURE_SLOT_ORDER.map((key) => (
              <FoodChip
                key={key}
                name={MEASURE_SLOT_LABEL[key]}
                selected={slots.includes(key)}
                onClick={() => toggleSlot(key)}
              />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-1.5">
            <span className="text-grey-700 text-sm leading-normal font-bold">목표</span>
            <span className="text-grey-400 text-xs leading-normal font-normal">
              비워 두면 비교하지 않아요
            </span>
          </h3>
          <div className="flex gap-2.5">
            <TargetField label="공복" value={fasting} onChange={setFasting} />
            <TargetField
              label={hours ? `식후 ${formatDuration(hours)}` : '식후'}
              value={postMeal}
              onChange={setPostMeal}
            />
          </div>
          {isValid && (
            <p className="text-grey-500 text-xs leading-normal">
              {USUAL_MIN}~{USUAL_MAX} 밖의 숫자면 한 번 더 확인해요
            </p>
          )}
          {!isValid && (
            <p className="text-t7 text-red-500">
              {slots.length === 0
                ? '재는 때를 하나 이상 골라 주세요'
                : `${GLUCOSE_MIN}~${GLUCOSE_MAX} 사이 숫자인지 확인해 주세요`}
            </p>
          )}
        </section>

        <section className="rounded-banner flex flex-col gap-2 bg-yellow-50 p-4.5">
          <h3 className="text-t6 text-grey-900 font-bold">바뀌는 것</h3>
          {changes.length === 0 ? (
            <p className="text-grey-600 text-sm leading-normal">지금 기준과 같아요</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {changes.map(({ label, from, to }) => (
                <li key={label} className="flex items-center gap-2 text-sm leading-normal">
                  <span className="text-grey-600 flex-1 font-medium">{label}</span>
                  <span className="text-grey-400">{from}</span>
                  <img src={iconChevronSm} alt="→" width={14} height={14} />
                  <span className="text-grey-900 font-bold">{to}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-grey-500 text-xs leading-normal">
            {formatMonthDay(applyFrom)}부터 적용 ·{' '}
            <button
              type="button"
              className="text-grey-700 font-bold underline"
              onClick={() => setPickingDate(true)}
            >
              바꾸기
            </button>
            <br />
            {/* 어제 이전부터 적용하면 서버가 그날부터 잰 혈당도 다시 판정. 오늘이면 저장한 시각부터 */}
            {applyFrom < today
              ? `${formatMonthDay(applyFrom)}부터 잰 기록도 새 기준으로 다시 세요`
              : '지금부터 잰 기록에 새 기준을 적용해요 · 그 전 기록은 그대로예요'}
          </p>
        </section>
      </div>

      <div className="fixed bottom-[max(--spacing(9),env(safe-area-inset-bottom))] left-1/2 w-full max-w-107.5 -translate-x-1/2 px-5">
        <button
          type="button"
          disabled={!isValid || changes.length === 0}
          className="text-subtitle-1 disabled:bg-grey-100 disabled:text-grey-400 bg-primary h-14 w-full rounded-xl leading-none text-white"
          onClick={() => void handleSave()}
        >
          이 기준으로 바꾸기
        </button>
      </div>
      {pickingDate && (
        <ProfileDateSheet
          title="언제부터 적용할까요?"
          description="진료일을 골라 주세요. 지난 날이면 그날 기록부터, 오늘이면 지금부터 새 기준으로 세요."
          initialDate={applyFrom}
          today={today}
          pick="past"
          min={earliest}
          submitLabel={(date) => `${formatMonthDay(date)}부터 적용`}
          onSave={(date) => {
            setEffectiveFrom(clampDate(date))
            setPickingDate(false)
          }}
          onClose={() => setPickingDate(false)}
        />
      )}
      {confirmUnusual && (
        <ConfirmSheet
          title="병원에서 들은 숫자가 맞나요?"
          summary={[
            ...(draft.targets.fasting !== null
              ? [{ label: '공복 목표', value: `${draft.targets.fasting} mg/dL 미만` }]
              : []),
            ...(draft.targets.postMeal !== null
              ? [{ label: '식후 목표', value: `${draft.targets.postMeal} mg/dL 미만` }]
              : []),
          ]}
          description="보통 듣는 범위(60~200)와 달라요. 맞으면 그대로 저장해요."
          confirmLabel="맞아요, 저장할게요"
          loading={saving}
          onConfirm={() => void handleSave()}
          onClose={() => setConfirmUnusual(false)}
        />
      )}
      {leaving && (
        <ConfirmDialog
          title="쓰던 내용을 버릴까요?"
          description="나가면 입력한 내용은 저장되지 않아요."
          confirmLabel="나가기"
          cancel={{ label: '계속 쓰기', onClick: () => setLeaving(false) }}
          onConfirm={goBack}
          onClose={() => setLeaving(false)}
        />
      )}
      {toast && (
        <Toast
          message="기준을 저장하지 못했어요. 잠시 후 다시 시도해 주세요"
          onClose={closeToast}
        />
      )}
    </main>
  )
}

export default CriteriaPage
