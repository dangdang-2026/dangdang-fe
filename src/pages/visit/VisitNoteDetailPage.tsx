import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import iconEye from '@/assets/icons/eye.svg'
import { toNoteExtraction } from '@/api/visitNote'
import { getVisitDetail, type VisitNoteResponse, type VisitResponse } from '@/api/visits'
import SubPageHeader from '@/components/common/SubPageHeader'
import { ROUTES } from '@/constants/routes'
import { useCriteria } from '@/hooks/useCriteria'
import { useGoBack } from '@/hooks/useGoBack'
import { useHospitalStore } from '@/stores/useHospitalStore'
import { useVisitStore } from '@/stores/useVisitStore'
import type { NoteFindingKey } from '@/types/visit'
import { formatVisitNoteDay } from '@/utils/visit'

const LABEL: Record<NoteFindingKey, string> = {
  measureSlots: '잴 때',
  postMealHours: '측정 시점',
  postMeal: '식후 목표',
  fasting: '공복 목표',
  nextVisit: '다음 진료일',
}

type NoteState =
  | { status: 'loading' }
  | { status: 'error' }
  // 지운 메모거나 다른 진료 메모면 null
  | { status: 'done'; visit: VisitResponse; note: VisitNoteResponse | null }

// 진료 메모 한 개 보기. 적은 글 전체와 AI 정리 결과를 읽기만
function VisitNoteDetailPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.VISIT_NOTES)
  const { visitId = '', noteId = '' } = useParams()
  const criteria = useCriteria()
  const hospitals = useHospitalStore((state) => state.hospitals)
  // 지금 진료 메모면 다시 정리 · 결과 확인으로 이어 줌
  const isCurrent = useVisitStore(
    (state) => state.noteVisitId === visitId && state.noteId === noteId && !state.noteDirty,
  )
  const [state, setState] = useState<NoteState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getVisitDetail(visitId).then(
      (detail) =>
        active &&
        setState({
          status: 'done',
          visit: detail,
          note: detail.notes.find((item) => String(item.noteId) === noteId) ?? null,
        }),
      () => active && setState({ status: 'error' }),
    )
    return () => {
      active = false
    }
  }, [visitId, noteId, attempt])

  const header = <SubPageHeader title="진료 메모" onBack={goBack} />

  if (state.status !== 'done' || !state.note) {
    const message =
      state.status === 'loading'
        ? null
        : state.status === 'error'
          ? '진료 메모를 불러오지 못했어요.'
          : '지웠거나 없는 메모예요.'
    return (
      <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white px-5 pt-2">
        {header}
        {message === null ? (
          <p className="text-grey-500 mt-10 text-center text-sm">진료 메모를 불러오는 중…</p>
        ) : (
          <div className="mt-10 flex flex-col items-center gap-4">
            <p className="text-grey-600 text-center text-sm leading-relaxed">{message}</p>
            {state.status === 'error' && (
              <button
                type="button"
                className="text-grey-800 rounded-xl bg-yellow-50 px-5 py-3 text-base font-bold"
                onClick={() => {
                  setState({ status: 'loading' })
                  setAttempt((count) => count + 1)
                }}
              >
                다시 불러오기
              </button>
            )}
          </div>
        )}
      </main>
    )
  }

  const { visit, note } = state
  const hospital = hospitals.find((item) => item.id === String(visit.careSiteId))?.name
  // 지난 메모라 지금 기준과 비교하지 않고 찾은 값과 근거만 보여 줌
  const result = note.aiExtract ? toNoteExtraction(note.aiExtract, criteria, null) : null

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2 pb-[max(--spacing(7.5),env(safe-area-inset-bottom))]">
      {header}

      <div className="mt-3 flex flex-col gap-1">
        <h2 className="text-t3 text-grey-900">{formatVisitNoteDay(visit.visitAt)}</h2>
        {hospital && <p className="text-grey-600 text-sm leading-relaxed">{hospital}</p>}
      </div>

      <p className="bg-grey-100 rounded-key text-grey-900 mt-5 px-4 py-3.5 text-base leading-relaxed break-words whitespace-pre-wrap">
        {note.content}
      </p>

      <section className="mt-7 mb-8 flex flex-col gap-3">
        <h3 className="text-grey-900 text-lg leading-snug font-bold">AI 정리 결과</h3>
        {!result ? (
          <p className="text-grey-600 text-sm leading-relaxed">
            정리한 결과가 없어요. 아직 정리하지 않았거나 정리한 뒤 메모를 고쳤어요.
          </p>
        ) : result.findings.length === 0 ? (
          <p className="text-grey-600 text-sm leading-relaxed">
            잴 때·측정 시점·목표 수치·다음 진료일을 찾지 못했어요.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {result.findings.map((finding) => (
              <li
                key={finding.key}
                className="border-grey-200 rounded-key flex flex-col gap-1 border-2 px-4 py-3.5"
              >
                <span className="text-t7 text-grey-600 leading-snug font-medium">
                  {LABEL[finding.key]}
                </span>
                <span className="text-grey-900 text-base leading-snug font-bold">
                  {finding.text}
                </span>
                {finding.quote && <span className="text-t7 text-grey-600">“{finding.quote}”</span>}
              </li>
            ))}
          </ul>
        )}
        {result?.insulinSkipped && (
          <p className="bg-grey-50 text-t7 text-grey-700 flex items-start gap-2 rounded-xl px-3.5 py-3 leading-relaxed">
            <img src={iconEye} alt="" width={18} height={18} className="shrink-0" />
            인슐린 · 약 이야기는 정리하지 않았어요.
          </p>
        )}
      </section>

      {/* 지금 진료 메모만 다시 정리하거나 결과로 기준을 바꿀 수 있음 */}
      {isCurrent && (
        <button
          type="button"
          className="bg-primary rounded-key mt-auto py-4 text-base leading-snug font-bold text-white"
          onClick={() => navigate(result ? ROUTES.VISIT_NOTE_RESULT : ROUTES.VISIT_NOTE)}
        >
          {result ? '정리 결과로 바꾸기' : '다시 정리하기'}
        </button>
      )}
    </main>
  )
}

export default VisitNoteDetailPage
