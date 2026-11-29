import { useCallback, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import iconInfo from '@/assets/icons/community/info.svg'
import iconCalendar from '@/assets/icons/postpartum/calendar-sm.svg'
import iconChevron from '@/assets/icons/postpartum/chevron-sm.svg'
import ConfirmDialog from '@/components/common/ConfirmDialog'
import SubPageHeader from '@/components/common/SubPageHeader'
import Toast from '@/components/common/Toast'
import ProfileDateSheet from '@/components/my/ProfileDateSheet'
import ChoiceChip from '@/components/postpartum/ChoiceChip'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useHospitalStore } from '@/stores/useHospitalStore'
import {
  deletePostpartumCheck,
  savePostpartumCheck,
  useProfileStore,
  type PostpartumCheck,
} from '@/stores/useProfileStore'
import { parseDateKey, startOfDay, toDateKey } from '@/utils/date'
import { CHECK_PRESETS, REMIND_LABEL, formatDotDate } from '@/utils/postpartum'

type Remind = PostpartumCheck['remind'][number]

type Draft = {
  preset: string | null
  customName: string
  // YYYY-MM-DD
  date: string | null
  remind: Remind[]
  placePreset: string | null
  customPlace: string
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-grey-600 text-sm leading-snug font-medium">{label}</h2>
      {children}
    </section>
  )
}

// Figma E-08 산후 검사 일정 등록. ?id= 이면 날짜 바꾸기
function CheckSchedulePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const [deleting, setDeleting] = useState(false)
  const closeDelete = useCallback(() => setDeleting(false), [])
  const goBack = useGoBack(ROUTES.TODAY)
  const [searchParams] = useSearchParams()
  const checks = useProfileStore((state) => state.postpartumChecks)
  const editing = checks.find((check) => check.id === searchParams.get('id'))
  // 참고 정보를 보고 돌아오면 적던 내용 그대로
  const draft = (location.state as { draft?: Draft } | null)?.draft

  const initialName = editing?.name ?? CHECK_PRESETS[0]
  const [preset, setPreset] = useState<string | null>(
    draft ? draft.preset : CHECK_PRESETS.includes(initialName) ? initialName : null,
  )
  const [customName, setCustomName] = useState(
    draft?.customName ?? (CHECK_PRESETS.includes(initialName) ? '' : initialName),
  )
  const [date, setDate] = useState<Date | null>(
    parseDateKey(draft ? draft.date : (editing?.date ?? null)),
  )
  const [remind, setRemind] = useState<Remind[]>(
    draft?.remind ?? editing?.remind ?? ['eve', 'morning'],
  )
  // 장소 칩은 등록한 병원 이름. 새 일정은 대표 병원부터
  const hospitals = useHospitalStore((state) => state.hospitals)
  const placePresets = [...new Set(hospitals.map((item) => item.name))]
  const initialPlace = editing ? (editing.place ?? '') : (placePresets[0] ?? '')
  const [placePreset, setPlacePreset] = useState<string | null>(
    draft ? draft.placePreset : placePresets.includes(initialPlace) ? initialPlace : null,
  )
  const [customPlace, setCustomPlace] = useState(
    draft?.customPlace ?? (placePresets.includes(initialPlace) ? '' : initialPlace),
  )
  const [picking, setPicking] = useState(false)
  const today = startOfDay(new Date())

  const name = preset ?? customName.trim()
  const place = (placePreset ?? customPlace.trim()) || null
  const canSave = !!date && !!name && !saving

  const toggleRemind = (key: Remind) =>
    setRemind((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    )

  const openGuide = () => {
    const current: Draft = {
      preset,
      customName,
      date: date ? toDateKey(date) : null,
      remind,
      placePreset,
      customPlace,
    }
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: { draft: current },
    })
    navigate(ROUTES.POSTPARTUM_GUIDE)
  }

  const save = () => {
    if (!date || !name || saving) return
    setSaving(true)
    savePostpartumCheck({ name, date: toDateKey(date), remind, place }, editing?.id)
      .then(() => navigate(ROUTES.TODAY, { replace: true }))
      .catch(() => {
        setToast('검사 일정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요')
        setSaving(false)
      })
  }

  const remove = () => {
    if (!editing || saving) return
    setSaving(true)
    deletePostpartumCheck(editing.id)
      .then(() => navigate(ROUTES.TODAY, { replace: true }))
      .catch(() => {
        setDeleting(false)
        setToast('검사 일정을 지우지 못했어요. 잠시 후 다시 시도해 주세요')
        setSaving(false)
      })
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-2 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      <SubPageHeader title="산후 검사 일정" onBack={goBack} />

      <div className="mt-3 flex flex-col gap-1.5">
        <h1 className="text-t3 text-grey-900">병원에서 들은 검사 날짜를 적어 주세요</h1>
        <p className="text-grey-600 text-sm leading-relaxed">
          검사 시기는 병원마다 달라요. 당당이 정하지 않아요.
        </p>
      </div>

      <div className="mt-5.5 mb-8 flex flex-col gap-5.5">
        <Section label="어떤 검사인가요?">
          <div className="flex flex-wrap gap-2">
            {CHECK_PRESETS.map((item) => (
              <ChoiceChip key={item} selected={preset === item} onClick={() => setPreset(item)}>
                {item}
              </ChoiceChip>
            ))}
            <ChoiceChip selected={preset === null} onClick={() => setPreset(null)}>
              직접 적기
            </ChoiceChip>
          </div>
          {preset === null && (
            <input
              value={customName}
              maxLength={20}
              aria-label="검사 이름"
              placeholder="검사 이름을 적어 주세요"
              className="bg-grey-50 text-grey-900 placeholder:text-grey-400 rounded-key focus:ring-primary px-4 py-3.5 text-base leading-snug font-medium outline-none focus:ring-2"
              onChange={(event) => setCustomName(event.target.value)}
            />
          )}
        </Section>

        <Section label="날짜">
          <button
            type="button"
            className="bg-grey-50 rounded-key flex items-center justify-between py-3.5 pr-3.5 pl-4 text-left"
            onClick={() => setPicking(true)}
          >
            <span
              className={`text-base leading-snug font-medium ${date ? 'text-grey-900' : 'text-grey-400'}`}
            >
              {date ? formatDotDate(date) : '날짜를 골라 주세요'}
            </span>
            <img src={iconCalendar} alt="" width={20} height={20} />
          </button>
        </Section>

        <Section label="어디서 하나요?">
          <div className="flex flex-wrap gap-2">
            {placePresets.map((item) => (
              <ChoiceChip
                key={item}
                selected={placePreset === item}
                onClick={() => setPlacePreset(item)}
              >
                {item}
              </ChoiceChip>
            ))}
            <ChoiceChip selected={placePreset === null} onClick={() => setPlacePreset(null)}>
              직접 적기
            </ChoiceChip>
          </div>
          {placePreset === null && (
            <input
              value={customPlace}
              maxLength={50}
              aria-label="검사 장소"
              placeholder="병원 이름을 적어 주세요 (안 적어도 돼요)"
              className="bg-grey-50 text-grey-900 placeholder:text-grey-400 rounded-key focus:ring-primary px-4 py-3.5 text-base leading-snug font-medium outline-none focus:ring-2"
              onChange={(event) => setCustomPlace(event.target.value)}
            />
          )}
        </Section>

        <Section label="미리 알려 드릴까요?">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(REMIND_LABEL) as Remind[]).map((key) => (
              <ChoiceChip
                key={key}
                selected={remind.includes(key)}
                onClick={() => toggleRemind(key)}
              >
                {REMIND_LABEL[key]}
              </ChoiceChip>
            ))}
            <ChoiceChip selected={remind.length === 0} onClick={() => setRemind([])}>
              알림 안 받을래요
            </ChoiceChip>
          </div>
        </Section>

        <button
          type="button"
          className="border-grey-200 flex items-center justify-between rounded-xl border px-3.5 py-3"
          onClick={openGuide}
        >
          <span className="text-body-3 text-grey-700 flex items-center gap-2">
            <img src={iconInfo} alt="" width={18} height={18} />
            학회 권고 보기 (참고 정보 · 출처 있음)
          </span>
          <img src={iconChevron} alt="" width={14} height={14} />
        </button>
      </div>

      <button
        type="button"
        disabled={!canSave}
        className="bg-primary disabled:bg-grey-100 disabled:text-grey-400 rounded-key mt-auto py-4 text-base leading-snug font-bold text-white"
        onClick={save}
      >
        {remind.length > 0 ? '저장하고 알림 받기' : '저장'}
      </button>
      {editing && (
        <button
          type="button"
          className="text-grey-500 mt-4 self-center text-sm leading-normal underline"
          onClick={() => setDeleting(true)}
        >
          일정 지우기
        </button>
      )}

      {deleting && (
        <ConfirmDialog
          title="이 검사 일정을 지울까요?"
          description="예약한 알림도 함께 지워져요."
          confirmLabel="지우기"
          danger
          onConfirm={remove}
          onClose={closeDelete}
        />
      )}

      {picking && (
        <ProfileDateSheet
          title="검사 날짜"
          description="병원에서 들은 날짜를 골라 주세요."
          initialDate={date}
          today={today}
          pick="future"
          submitLabel="이 날로 할게요"
          onSave={(next) => {
            setDate(next)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default CheckSchedulePage
