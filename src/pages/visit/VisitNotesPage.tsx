import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import iconChevronMd from '@/assets/icons/chevron-md.svg'
import { getAllVisitNotes, type VisitNoteEntry } from '@/api/visits'
import SubPageHeader from '@/components/common/SubPageHeader'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useHospitalStore } from '@/stores/useHospitalStore'
import { formatVisitNoteDay, visitNotePath } from '@/utils/visit'

type NotesState =
  { status: 'loading' } | { status: 'error' } | { status: 'done'; entries: VisitNoteEntry[] }

// 진료 메모 모아 보기. 디자인에 없는 화면이라 지난 진료 리포트 목록 모양을 빌려 씀
function VisitNotesPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.VISIT)
  const hospitals = useHospitalStore((state) => state.hospitals)
  const [notes, setNotes] = useState<NotesState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAllVisitNotes().then(
      (entries) => active && setNotes({ status: 'done', entries }),
      () => active && setNotes({ status: 'error' }),
    )
    return () => {
      active = false
    }
  }, [attempt])

  const retry = () => {
    setNotes({ status: 'loading' })
    setAttempt((count) => count + 1)
  }

  // 지운 병원이면 이름 없이
  const hospitalName = (careSiteId: number | null) =>
    hospitals.find((item) => item.id === String(careSiteId))?.name

  return (
    <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white px-5 pt-2 pb-10">
      <SubPageHeader title="지난 진료 메모" onBack={goBack} />

      {notes.status === 'loading' && (
        <p className="text-grey-500 mt-10 text-center text-sm">진료 메모를 불러오는 중…</p>
      )}

      {notes.status === 'error' && (
        <div className="mt-10 flex flex-col items-center gap-4">
          <p className="text-grey-600 text-center text-sm leading-relaxed">
            진료 메모를 불러오지 못했어요.
            <br />
            인터넷 연결을 확인하고 다시 시도해 주세요.
          </p>
          <button
            type="button"
            className="text-grey-800 rounded-xl bg-yellow-50 px-5 py-3 text-base font-bold"
            onClick={retry}
          >
            다시 불러오기
          </button>
        </div>
      )}

      {notes.status === 'done' &&
        (notes.entries.length === 0 ? (
          <div className="mt-3 flex flex-col gap-4">
            <p className="text-grey-500 border-grey-200 rounded-2xl border px-4.5 py-6 text-center text-sm leading-normal">
              진료 후 메모를 쓰면 여기에 남아요
            </p>
            <button
              type="button"
              className="text-grey-800 h-12 rounded-xl bg-yellow-50 text-base leading-none font-bold"
              onClick={() => navigate(ROUTES.VISIT_NOTE)}
            >
              진료 후 메모 쓰기
            </button>
          </div>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {notes.entries.map(({ visit, note }) => {
              const detail = [formatVisitNoteDay(visit.visitAt), hospitalName(visit.careSiteId)]
                .filter(Boolean)
                .join(' · ')
              return (
                <li key={note.noteId}>
                  <button
                    type="button"
                    className="border-grey-200 flex w-full items-center gap-3 rounded-2xl border px-4.5 py-4 text-left"
                    onClick={() =>
                      navigate(visitNotePath(String(visit.visitId), String(note.noteId)))
                    }
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1 leading-snug">
                      <span className="flex items-center gap-2 text-sm leading-snug font-bold">
                        <span className="text-grey-900">{detail}</span>
                        {note.aiExtract && <span className="text-blue-500">AI 정리</span>}
                      </span>
                      <span className="text-t7 text-grey-600 line-clamp-2 leading-snug whitespace-pre-line">
                        {note.content}
                      </span>
                    </span>
                    <img src={iconChevronMd} alt="" width={16} height={16} />
                  </button>
                </li>
              )
            })}
          </ul>
        ))}
    </main>
  )
}

export default VisitNotesPage
