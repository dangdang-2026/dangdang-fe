import { useCallback, useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { toNoteExtraction, type ServerExtract } from '@/api/visitNote'
import { getVisitNotes } from '@/api/visits'
import iconCheckDark from '@/assets/icons/check-dark.svg'
import iconEye from '@/assets/icons/eye.svg'
import SubPageHeader from '@/components/common/SubPageHeader'
import Toast from '@/components/common/Toast'
import { ROUTES } from '@/constants/routes'
import { useCriteria } from '@/hooks/useCriteria'
import { useGoBack } from '@/hooks/useGoBack'
import { clearVisitNote, saveNextVisit, useVisitStore } from '@/stores/useVisitStore'
import type { CriteriaPrefill, MeasureSlotKey } from '@/types/criteria'
import type { NoteExtraction, NoteFinding, NoteFindingKey } from '@/types/visit'
import { formatMeasureSlots, formatPostMealHours, formatTarget } from '@/utils/criteria'

const LABEL: Record<NoteFindingKey, string> = {
  measureSlots: '잴 때',
  postMealHours: '측정 시점',
  postMeal: '식후 목표',
  fasting: '공복 목표',
  nextVisit: '다음 진료일',
}

type FindingItemProps = {
  finding: NoteFinding
  // 기준 항목은 지금 값 → 바뀌는 값
  from: string | null
  checked: boolean
  onToggle: () => void
}

// 찾은 항목 한 줄. 애매해도 값은 보여 주고 확인 필요를 붙임
function FindingItem({ finding, from, checked, onToggle }: FindingItemProps) {
  const value = from ? `${from} → ${finding.text}` : finding.text

  // 테두리 두께를 같게 둬서 체크할 때 흔들리지 않게
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={finding.blocked}
      className={`rounded-key flex w-full items-start gap-3 border-2 px-4 py-3.5 text-left disabled:opacity-50 ${
        checked ? 'border-primary' : 'border-grey-200'
      }`}
      onClick={onToggle}
    >
      {checked ? (
        <span className="bg-primary flex size-5.5 shrink-0 items-center justify-center rounded-md">
          <img src={iconCheckDark} alt="" width={14} height={14} />
        </span>
      ) : (
        <span className="border-grey-300 size-5.5 shrink-0 rounded-md border-2" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-t7 text-grey-600 leading-snug font-medium">
          {LABEL[finding.key]}
          {finding.needsCheck && ' · 확인 필요'}
        </span>
        <span
          className={`text-base leading-snug font-bold ${
            finding.needsCheck ? 'text-grey-600' : 'text-grey-900'
          }`}
        >
          {value}
        </span>
        {(finding.quote || finding.needsCheck) && (
          <span className="text-t7 text-grey-600">
            {finding.quote ? `“${finding.quote}”` : ''}
            {finding.needsCheck && `${finding.quote ? ' — ' : ''}${finding.needsCheck}`}
          </span>
        )}
      </span>
    </button>
  )
}

type SavedResult =
  | { status: 'loading' }
  | { status: 'error' }
  // 서버에 정리 결과가 없으면 null
  | { status: 'done'; extract: ServerExtract | null }

// 새로고침 등으로 넘겨받은 결과가 없으면 지금 진료 메모의 서버 정리 결과로 다시 보여 줌
function SavedNoteResult() {
  const goBack = useGoBack(ROUTES.VISIT_NOTE)
  const criteria = useCriteria()
  const nextVisitAt = useVisitStore((state) => state.nextVisitAt)
  const [saved, setSaved] = useState<SavedResult>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const { noteVisitId, noteId, noteDirty } = useVisitStore.getState()
    let active = true
    // 서버에 없는 메모거나 정리 뒤 기기에서 고쳤으면 예전 결과라 메모 쓰기로
    const load =
      !noteVisitId || !noteId || noteDirty
        ? Promise.resolve(null)
        : getVisitNotes(noteVisitId).then(
            (notes) => notes.find((item) => String(item.noteId) === noteId)?.aiExtract ?? null,
          )
    load.then(
      (extract) => active && setSaved({ status: 'done', extract }),
      () => active && setSaved({ status: 'error' }),
    )
    return () => {
      active = false
    }
  }, [attempt])

  if (saved.status === 'done') {
    if (!saved.extract) return <Navigate to={ROUTES.VISIT_NOTE} replace />
    return <NoteResult result={toNoteExtraction(saved.extract, criteria, nextVisitAt)} />
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2">
      <SubPageHeader title="정리 결과 확인" onBack={goBack} />
      {saved.status === 'loading' ? (
        <p className="text-grey-500 mt-10 text-center text-sm">정리 결과를 불러오는 중…</p>
      ) : (
        <div className="mt-10 flex flex-col items-center gap-4">
          <p className="text-grey-600 text-center text-sm leading-relaxed">
            정리 결과를 불러오지 못했어요.
            <br />
            인터넷 연결을 확인하고 다시 시도해 주세요.
          </p>
          <button
            type="button"
            className="text-grey-800 rounded-xl bg-yellow-50 px-5 py-3 text-base font-bold"
            onClick={() => {
              setSaved({ status: 'loading' })
              setAttempt((count) => count + 1)
            }}
          >
            다시 불러오기
          </button>
        </div>
      )}
    </main>
  )
}

// Figma C-12 진료 메모 AI 정리 결과. 정리 직후엔 넘겨받은 결과, 아니면 서버 값으로
function VisitNoteResultPage() {
  const location = useLocation()
  const result = (location.state as { result?: NoteExtraction } | null)?.result
  return result ? <NoteResult result={result} /> : <SavedNoteResult />
}

// 정리 결과 확인. 체크한 것만 바꿈
function NoteResult({ result }: { result: NoteExtraction }) {
  const navigate = useNavigate()
  const back = useGoBack(ROUTES.VISIT_NOTE)
  const criteria = useCriteria()
  // 결과 화면을 떠나면 정리를 마친 메모는 작성창에서 비움(서버 메모는 모아 보기에 남음)
  const leave = (go: () => void) => {
    clearVisitNote()
    go()
  }
  const goBack = () => leave(back)
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  // 애매한 항목은 체크 안 한 채로 시작
  const [checked, setChecked] = useState<NoteFindingKey[]>(() =>
    result.findings.filter((item) => !item.needsCheck).map((item) => item.key),
  )
  const { findings, insulinSkipped } = result

  const getFrom = (key: NoteFindingKey) => {
    if (key === 'measureSlots') return formatMeasureSlots(criteria.measureSlots)
    if (key === 'postMealHours') return formatPostMealHours(criteria.postMealHours)
    if (key === 'postMeal') return formatTarget(criteria.targets.postMeal)
    if (key === 'fasting') return formatTarget(criteria.targets.fasting)
    return null
  }

  const toggle = (key: NoteFindingKey) => {
    setChecked((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    )
  }

  const handleApply = async () => {
    const selected = findings.filter((item) => checked.includes(item.key))
    const prefill: CriteriaPrefill = {}
    let visitChanged = false
    for (const { key, value } of selected) {
      // 지금 진료일과 같으면 보내지 않음. 못 남기면 원래 날짜로 돌아가 진료 탭에서 다시 정함
      if (key === 'nextVisit') {
        if (String(value) === useVisitStore.getState().nextVisitAt) continue
        // 진료 후 메모라 지금 진료는 다녀온 것. 못 남기면 여기서 알리고 멈춤
        try {
          await saveNextVisit(String(value), { visited: true })
        } catch {
          setToast('다음 진료일을 저장하지 못했어요. 잠시 후 다시 시도해 주세요')
          return
        }
        visitChanged = true
      } else if (key === 'measureSlots')
        prefill.measureSlots = String(value).split(',') as MeasureSlotKey[]
      else prefill[key] = Number(value)
    }
    // 기준 항목이 있으면 기준 바꾸기에서 전후 확인 후 저장
    if (Object.keys(prefill).length > 0) {
      leave(() => navigate(ROUTES.VISIT_CRITERIA, { replace: true, state: { prefill } }))
    } else {
      const toast = visitChanged ? '다음 진료일을 바꿨어요' : '다음 진료일은 그대로예요'
      leave(() => navigate(ROUTES.VISIT, { replace: true, state: { toast } }))
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2 pb-[max(--spacing(7.5),env(safe-area-inset-bottom))]">
      <SubPageHeader title="정리 결과 확인" onBack={goBack} />

      <div className="mt-3 flex flex-col gap-1.5">
        <h2 className="text-t3 text-grey-900">
          {findings.length > 0 ? '메모에서 이렇게 찾았어요' : '메모에서 찾지 못했어요'}
        </h2>
        <p className="text-grey-600 text-sm leading-relaxed">
          {findings.length > 0
            ? '맞는 것만 체크해 주세요. 체크한 것만 바꿔요.'
            : '잴 때·측정 시점·목표 수치·다음 진료일이 없어요. 직접 적어 주세요.'}
        </p>
      </div>

      <div className="mt-5 mb-8 flex flex-col gap-5">
        {findings.length > 0 && (
          <p className="bg-grey-100 rounded-key text-grey-700 p-4 text-sm leading-normal">
            AI가 찾은 내용이에요.
            <br />
            병원에서 들은 것과 같은지 확인해 주세요.
          </p>
        )}
        {findings.map((finding) => (
          <FindingItem
            key={finding.key}
            finding={finding}
            from={getFrom(finding.key)}
            checked={checked.includes(finding.key)}
            onToggle={() => toggle(finding.key)}
          />
        ))}

        {insulinSkipped && (
          <p className="bg-grey-50 text-t7 text-grey-700 flex items-start gap-2 rounded-xl px-3.5 py-3 leading-relaxed">
            <img src={iconEye} alt="" width={18} height={18} className="shrink-0" />
            인슐린 · 약 이야기는 정리하지 않았어요. 약은 인슐린 기록에서 직접 적어 주세요.
          </p>
        )}
      </div>

      {findings.length > 0 ? (
        <button
          type="button"
          disabled={checked.length === 0}
          className="bg-primary disabled:bg-grey-100 disabled:text-grey-400 rounded-key mt-auto py-4 text-base leading-snug font-bold text-white"
          onClick={() => void handleApply()}
        >
          {checked.length > 0 ? `체크한 ${checked.length}개 바꾸기` : '바꿀 것을 체크해 주세요'}
        </button>
      ) : (
        <button
          type="button"
          className="bg-primary rounded-key mt-auto py-4 text-base leading-snug font-bold text-white"
          onClick={() => leave(() => navigate(ROUTES.VISIT_CRITERIA, { replace: true }))}
        >
          직접 바꾸기
        </button>
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default VisitNoteResultPage
