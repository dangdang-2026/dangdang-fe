import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import iconCalendar from '@/assets/icons/hospital/calendar.svg'
import iconPhone from '@/assets/icons/hospital/phone.svg'
import iconInfo from '@/assets/icons/info-lg.svg'
import iconChevron from '@/assets/icons/postpartum/chevron-md.svg'
import iconPlus from '@/assets/icons/postpartum/plus.svg'
import SubPageHeader from '@/components/common/SubPageHeader'
import Toast from '@/components/common/Toast'
import HospitalDeleteSheet from '@/components/hospital/HospitalDeleteSheet'
import HospitalSheet from '@/components/hospital/HospitalSheet'
import { DEPARTMENTS, DEPARTMENT_CHIP, DEPARTMENT_NOTE } from '@/constants/hospital'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useVisitHospitalId } from '@/hooks/useVisitHospital'
import {
  deleteHospitalLater,
  HospitalGoneError,
  saveHospitalEdit,
  saveNewHospital,
  useHospitalStore,
} from '@/stores/useHospitalStore'
import {
  reloadVisitsAfterCareSiteDelete,
  sameTime,
  saveNextVisit,
  saveSiteVisit,
  useVisitStore,
} from '@/stores/useVisitStore'
import type { Hospital, HospitalInfo } from '@/types/hospital'
import { objectParticle } from '@/utils/josa'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// 예: 10/24 (금)
const formatVisitDay = (iso: string) => {
  const at = new Date(iso)
  return `${at.getMonth() + 1}/${at.getDate()} (${WEEKDAYS[at.getDay()]})`
}

type Sheet =
  | { mode: 'add'; info: HospitalInfo; manual: boolean }
  | { mode: 'edit'; hospital: Hospital; index: number }

// Figma C-14 다니는 병원 · 진료과. 첫 번째 병원이 홈·진료 탭의 대표 병원
function HospitalsPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.MY)
  const hospitals = useHospitalStore((state) => state.hospitals)
  const setDraft = useHospitalStore((state) => state.setDraft)
  const nextVisitAt = useVisitStore((state) => state.nextVisitAt)
  const siteVisits = useVisitStore((state) => state.siteVisits)
  // 지금 진료 일정의 병원. 진료일은 진료 탭과 같은 값, 시트에선 진료일을 숨김
  const visitHospitalId = useVisitHospitalId()

  // 병원 찾기에서 고르고 돌아오면 바로 추가 시트
  const [sheet, setSheet] = useState<Sheet | null>(() => {
    const draft = useHospitalStore.getState().draft
    return draft ? { mode: 'add', ...draft } : null
  })
  const [deleting, setDeleting] = useState<{ hospital: Hospital; index: number } | null>(null)
  const [toast, setToast] = useState<{
    message: string
    action?: { label: string; onClick: () => void }
  } | null>(null)
  // 서버 저장 중엔 다시 눌러도 한 번만
  const [saving, setSaving] = useState(false)
  const closeToast = useCallback(() => setToast(null), [])

  const closeSheet = () => {
    setSheet(null)
    setDraft(null)
  }

  // 다른 병원은 그 병원의 서버 진료 일정
  const visitOf = (hospital: Hospital) =>
    hospital.id === visitHospitalId ? nextVisitAt : (siteVisits[hospital.id]?.visitAt ?? null)

  // 다른 병원 진료일을 진료 일정으로 남김. 못 남기면 원래 날짜로 돌아가고 알려 줌
  const saveVisit = (hospitalId: string, at: string | null) =>
    saveSiteVisit(hospitalId, at).catch(() =>
      setToast({ message: '진료일을 저장하지 못했어요. 잠시 후 다시 시도해 주세요' }),
    )

  const save = async (input: Omit<Hospital, 'id'>) => {
    if (!sheet || saving) return
    if (sheet.mode === 'add') {
      const first = hospitals.length === 0
      setSaving(true)
      let saved: Hospital
      try {
        saved = await saveNewHospital(input)
      } catch {
        // 시트는 열어 둬 다시 누를 수 있게
        setToast({ message: '병원을 추가하지 못했어요. 잠시 후 다시 시도해 주세요' })
        return
      } finally {
        setSaving(false)
      }
      // 첫 병원은 지금 진료 일정으로(못 남기면 진료 탭에서 다시 정함), 다른 병원은 그 병원 일정으로
      if (first) saveNextVisit(input.nextVisitAt).catch(() => {})
      else if (input.nextVisitAt) void saveVisit(saved.id, input.nextVisitAt)
      setToast({ message: `${input.name}${objectParticle(input.name)} 추가했어요` })
      closeSheet()
      return
    }
    // 화면은 바로 고치고 시트를 닫음. 서버에 못 저장하면 원래대로
    closeSheet()
    const { hospital } = sheet
    if (hospital.id !== visitHospitalId && !sameTime(visitOf(hospital), input.nextVisitAt)) {
      void saveVisit(hospital.id, input.nextVisitAt)
    }
    try {
      await saveHospitalEdit(hospital.id, { ...input, nextVisitAt: hospital.nextVisitAt })
      setToast({ message: '병원 정보를 고쳤어요' })
    } catch (error) {
      setToast({
        message:
          error instanceof HospitalGoneError
            ? '이미 지워진 병원이에요'
            : '병원 정보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요',
      })
    }
  }

  // 화면에서 바로 빼고 되돌리기를 기다린 뒤 서버에서 지움. 못 지우면 다시 보임
  const confirmDelete = () => {
    if (!deleting) return
    const { hospital } = deleting
    setDeleting(null)
    const undo = deleteHospitalLater(hospital.id, {
      onDeleted: (wasPrimary, next) => {
        // 서버가 같이 지운 그 병원 일정만 빠지고 다른 병원 진료일은 그대로. 질문 · 메모도 새 일정으로 다시 맞춤
        reloadVisitsAfterCareSiteDelete(hospital.id)
          .then(() => {
            // 진료일이 없어졌을 때만 새 대표 병원에 적어 둔 다가오는 진료일을 이어받음. 그사이 대표가 또 바뀌었으면 안 씀
            if (!wasPrimary || !next?.nextVisitAt || useVisitStore.getState().nextVisitAt) return
            if (useHospitalStore.getState().hospitals[0]?.id !== next.id) return
            if (new Date(next.nextVisitAt) <= new Date()) return
            return saveNextVisit(next.nextVisitAt)
          })
          .catch(() => {})
      },
      // 되돌린 병원 일정은 서버에서 안 지워서 진료일은 그대로
      onRestoredPrimary: () => {},
      onFailed: () =>
        setToast({ message: `${hospital.name}${objectParticle(hospital.name)} 지우지 못했어요` }),
    })
    setToast({
      message: '병원을 지웠어요',
      action: {
        label: '되돌리기',
        // 앱을 잠시 내렸다 오면 이미 서버에서 지웠을 수 있음
        // 토스트가 버튼을 누른 뒤 스스로 닫히므로 실패 안내는 그다음에 띄움
        onClick: () => {
          if (!undo())
            window.setTimeout(() => setToast({ message: '이미 지워서 되돌릴 수 없어요' }), 0)
        },
      },
    })
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white px-5 pt-2 pb-30 break-keep">
      <SubPageHeader title="다니는 병원" onBack={goBack} />

      <div className="mt-3 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-hero text-grey-900">다니는 병원을 모두 적어 두세요</h2>
          <p className="text-grey-600 text-sm leading-relaxed">
            산부인과와 내분비내과를 함께 다니기도 해요. 병원마다 다음 진료일·연락처·리포트를 따로
            관리해요.
          </p>
        </div>

        {hospitals.map((hospital, index) => {
          const visit = visitOf(hospital)
          const note = DEPARTMENT_NOTE[hospital.department]
          return (
            <section
              key={hospital.id}
              className="border-grey-200 relative flex flex-col gap-2.5 rounded-2xl border p-4"
            >
              <button
                type="button"
                className="flex items-center gap-2 text-left after:absolute after:inset-0"
                onClick={() => setSheet({ mode: 'edit', hospital, index })}
              >
                <span
                  className={`text-grey-800 rounded-md px-2 py-0.5 text-xs leading-snug font-bold ${DEPARTMENT_CHIP[hospital.department]}`}
                >
                  {hospital.department}
                </span>
                <span className="text-grey-900 flex-1 text-base leading-snug font-bold">
                  {hospital.name}
                </span>
                <img src={iconChevron} alt="" width={16} height={16} />
              </button>
              {note && <p className="text-t7 text-grey-600">{note}</p>}
              <div className="text-body-3 text-grey-800 flex gap-4">
                <span className="flex items-center gap-1.5">
                  <img src={iconCalendar} alt="" width={16} height={16} />
                  {visit ? `다음 진료 ${formatVisitDay(visit)}` : '다음 진료일 미정'}
                </span>
                {hospital.phone && (
                  // 카드 전체를 누르는 버튼 위로 올림
                  <a href={`tel:${hospital.phone}`} className="relative flex items-center gap-1.5">
                    <img src={iconPhone} alt="" width={16} height={16} />
                    전화
                  </a>
                )}
              </div>
            </section>
          )
        })}

        <button
          type="button"
          className="bg-grey-50 text-t6 text-grey-800 flex items-center gap-2 rounded-2xl px-4 py-3.5 font-bold"
          onClick={() => navigate(ROUTES.MY_HOSPITAL_SEARCH)}
        >
          <img src={iconPlus} alt="" width={20} height={20} />
          병원 · 진료과 추가
        </button>

        <div className="flex gap-1.5">
          {DEPARTMENTS.map((department) => (
            <span
              key={department}
              className="bg-grey-100 text-grey-700 rounded-md px-2 py-0.5 text-xs leading-snug font-bold"
            >
              {department}
            </span>
          ))}
        </div>

        <p className="bg-grey-50 text-t7 text-grey-700 flex items-start gap-2 rounded-xl px-3.5 py-3 leading-relaxed">
          <img src={iconInfo} alt="" width={18} height={18} className="shrink-0" />
          어느 과에서 관리하는지는 병원마다 달라요. 출산 뒤에는 내분비내과에서 이어서 볼 수도
          있어요.
        </p>
      </div>

      {sheet?.mode === 'add' && (
        <HospitalSheet
          info={sheet.info}
          nextVisitAt={null}
          manual={sheet.manual}
          onSave={(input) => void save(input)}
          onClose={closeSheet}
        />
      )}
      {sheet?.mode === 'edit' && (
        <HospitalSheet
          editing
          hideVisit={sheet.hospital.id === visitHospitalId}
          info={sheet.hospital}
          department={sheet.hospital.department}
          nextVisitAt={visitOf(sheet.hospital)}
          manual={!sheet.hospital.address}
          onSave={(input) => void save(input)}
          onDelete={() => {
            setDeleting({ hospital: sheet.hospital, index: sheet.index })
            setSheet(null)
          }}
          onClose={closeSheet}
        />
      )}
      {deleting && (
        <HospitalDeleteSheet
          name={deleting.hospital.name}
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        />
      )}
      {toast && <Toast message={toast.message} action={toast.action} onClose={closeToast} />}
    </main>
  )
}

export default HospitalsPage
