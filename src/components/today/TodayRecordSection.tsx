import { Link } from 'react-router'
import EmptyRecordCard from '@/components/glucose/EmptyRecordCard'
import { GLUCOSE_LOW } from '@/constants/glucose'
import { ROUTES } from '@/constants/routes'
import { useFoods } from '@/hooks/useFoods'
import { useCriteriaStore } from '@/stores/useCriteriaStore'
import type { Criteria } from '@/types/criteria'
import type { Food, GlucoseRecord, InsulinRecord, Meal } from '@/types/glucose'
import { getCriteriaAt } from '@/utils/criteria'
import { formatTime } from '@/utils/date'
import { formatGlucose, getSlotLabel, getTarget, isAboveTarget } from '@/utils/glucose'
import { formatInsulinLabel } from '@/utils/insulin'
import { formatMealLabel } from '@/utils/meal'

type TodayRecordSectionProps = {
  meals: Meal[]
  records: GlucoseRecord[]
  insulins?: InsulinRecord[]
  postMealHours: number | null
  // 저녁 이후 놓친 식후 측정. "나중에 채우기" 줄로
  missed?: { meal: Meal; dueAt: Date }[]
  onInputGlucose: () => void
}

type TimelineItem = {
  id: string
  at: Date
  label: string
  // 혈당 수치. HI · LO면 그 글자
  value?: string
  // HI · LO는 숫자가 아니라 단위 없이
  meter?: boolean
  // 비어 있는 측정 자리(값 대신 —)
  blank?: boolean
  // 목표보다 높음 · 70 미만 낮음
  range?: 'high' | 'low'
}

const RANGE_NOTE = { high: '목표보다 높아요', low: '목표보다 낮아요' }

// 기록 화면처럼 잰 날 기준으로 목표 밖인지. 70 미만은 목표가 없어도 낮음
function getRange(record: GlucoseRecord, versions: Criteria[]) {
  if (record.meterLimit === 'LO' || record.value < GLUCOSE_LOW) return 'low' as const
  const criteria = getCriteriaAt(versions, new Date(record.measuredAt))
  const goal = getTarget(record.slot, criteria.targets, criteria.postMealHours)
  return isAboveTarget(record, goal) ? ('high' as const) : undefined
}

// 식사·혈당·인슐린을 시간순 한 줄씩
function toTimeline(
  meals: Meal[],
  records: GlucoseRecord[],
  insulins: InsulinRecord[],
  hours: number | null,
  foods: Food[],
  versions: Criteria[],
) {
  const items: TimelineItem[] = [
    ...meals.map((meal) => ({
      id: meal.id,
      at: new Date(meal.startedAt),
      label: formatMealLabel(meal, foods),
    })),
    ...records.map((record) => ({
      id: record.id,
      at: new Date(record.measuredAt),
      label: getSlotLabel(record.slot, record.mealType, hours),
      value: formatGlucose(record),
      range: getRange(record, versions),
      meter: !!record.meterLimit,
    })),
    ...insulins.map((insulin) => ({
      id: insulin.id,
      at: new Date(insulin.takenAt),
      label: formatInsulinLabel(insulin),
    })),
  ]
  return items.sort((a, b) => a.at.getTime() - b.at.getTime())
}

function TodayRecordSection({
  meals,
  records,
  insulins = [],
  postMealHours,
  missed = [],
  onInputGlucose,
}: TodayRecordSectionProps) {
  const foods = useFoods()
  const versions = useCriteriaStore((state) => state.versions)
  const blanks: TimelineItem[] = missed.map(({ meal, dueAt }) => ({
    id: `missed-${meal.id}`,
    at: dueAt,
    label: `${getSlotLabel('post-meal', meal.type, postMealHours)} · 나중에 채우기`,
    blank: true,
  }))
  const timeline = [
    ...toTimeline(meals, records, insulins, postMealHours, foods, versions),
    ...blanks,
    // 최근 기록이 위로
  ].sort((a, b) => b.at.getTime() - a.at.getTime())

  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-title-3 text-grey-900">오늘 기록</h2>
        {/* 기록이 없어도 지난 기록을 보러 갈 수 있게 */}
        <Link to={ROUTES.RECORDS} className="text-body-3 text-grey-500">
          전체 보기
        </Link>
      </div>

      {timeline.length > 0 ? (
        // Figma H-02 타임라인
        <ul className="mt-5 rounded-3xl bg-white py-1.5">
          {timeline.map(({ id, at, label, value, meter, blank, range }) => (
            <li key={id} className="flex items-center gap-3 px-4.5 py-3">
              <time dateTime={at.toISOString()} className="text-body-3 text-grey-400">
                {formatTime(at)}
              </time>
              <p className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-t6 text-grey-800 truncate font-bold">{label}</span>
                {range && (
                  <span className="text-caption text-grey-500 leading-normal font-medium">
                    {RANGE_NOTE[range]}
                  </span>
                )}
              </p>
              {value !== undefined && (
                <p className="flex items-baseline gap-1">
                  <span className={`text-t4 ${range ? 'text-red-500' : 'text-blue-500'}`}>
                    {value}
                  </span>
                  {!meter && (
                    <span className="text-caption text-grey-400 leading-normal font-medium">
                      mg/dL
                    </span>
                  )}
                </p>
              )}
              {blank && <span className="text-t4 text-blue-500">—</span>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          <EmptyRecordCard
            title="아직 기록이 없어요"
            description="공복 혈당부터 적어도 좋아요"
            onInputGlucose={onInputGlucose}
          />
        </div>
      )}
    </section>
  )
}

export default TodayRecordSection
