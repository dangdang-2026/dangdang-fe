import iconDropSm from '@/assets/icons/drop-sm.svg'
import iconMealSm from '@/assets/icons/meal-sm.svg'
import iconSnackSm from '@/assets/icons/quick/snack.svg'
import iconInsulin from '@/assets/icons/quick/insulin.svg'
import { GLUCOSE_LOW } from '@/constants/glucose'
import { useFoods } from '@/hooks/useFoods'
import { useCriteriaStore } from '@/stores/useCriteriaStore'
import type { Criteria } from '@/types/criteria'
import type { GlucoseRecord, InsulinRecord, Meal } from '@/types/glucose'
import { diffCriteria, getCriteriaAt } from '@/utils/criteria'
import { formatMeridiemTime, formatTime, isSameDay, startOfDay } from '@/utils/date'
import {
  formatGlucose,
  getLateMinutes,
  getSlotLabel,
  getTarget,
  isAboveTarget,
} from '@/utils/glucose'
import { formatInsulinLabel } from '@/utils/insulin'
import { formatMealLabel } from '@/utils/meal'

type RecordTimelineProps = {
  meals: Meal[]
  records: GlucoseRecord[]
  insulins?: InsulinRecord[]
  // 늦게 잼 계산용 전체 끼니
  allMeals: Meal[]
  // 이 날 병원 기준이 바뀌었으면 바뀐 시각 자리에 변경 표시
  day?: Date
  onSelectRecord?: (record: GlucoseRecord) => void
  onSelectMeal?: (meal: Meal) => void
  onSelectInsulin?: (insulin: InsulinRecord) => void
}

type Row =
  | { kind: 'meal'; at: Date; meal: Meal }
  | { kind: 'glucose'; at: Date; record: GlucoseRecord }
  | { kind: 'insulin'; at: Date; insulin: InsulinRecord }
  | { kind: 'criteria'; at: Date; criteria: Criteria; changes: ReturnType<typeof diffCriteria> }

// 늦게 잼·목표보다 높아요/낮아요 보조 문구. 수정됨은 시점 옆에
function getRecordNote(record: GlucoseRecord, allMeals: Meal[], criteria: Criteria) {
  const hours = criteria.postMealHours
  const notes: string[] = []
  const late = getLateMinutes(record, allMeals, hours)
  if (late > 0) notes.push(`${late}분 늦게 측정`)
  const goal = getTarget(record.slot, criteria.targets, hours)
  const isHigh = isAboveTarget(record, goal)
  if (isHigh) notes.push('목표보다 높아요')
  else if (record.meterLimit === 'LO' || record.value < GLUCOSE_LOW) notes.push('목표보다 낮아요')
  return { note: notes.join(' · '), isHigh }
}

// Figma D-01 날짜별 식사·혈당·인슐린 시간순 목록. 줄을 누르면 수정
function RecordTimeline({
  meals,
  records,
  insulins = [],
  allMeals,
  day,
  onSelectRecord,
  onSelectMeal,
  onSelectInsulin,
}: RecordTimelineProps) {
  const foods = useFoods()
  const versions = useCriteriaStore((state) => state.versions)
  // 그날 바뀐 기준마다 이전 버전과 비교. 첫 버전(처음 설정)은 뺌
  const changeRows: Row[] = day
    ? versions.flatMap((item, index) => {
        if (item.version <= 1 || index === 0) return []
        const at = new Date(item.appliedFrom)
        if (!isSameDay(at, day)) return []
        const changes = diffCriteria(versions[index - 1], item)
        return changes.length > 0
          ? [{ kind: 'criteria' as const, at, criteria: item, changes }]
          : []
      })
    : []
  // 같은 시각이면 기준 변경이 먼저. 서버도 잰 시각 ≥ 적용 시각이면 새 기준
  const rows: Row[] = [
    ...changeRows,
    ...meals.map((meal) => ({ kind: 'meal' as const, at: new Date(meal.startedAt), meal })),
    ...records.map((record) => ({
      kind: 'glucose' as const,
      at: new Date(record.measuredAt),
      record,
    })),
    ...insulins.map((insulin) => ({
      kind: 'insulin' as const,
      at: new Date(insulin.takenAt),
      insulin,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime())

  return (
    <ul className="rounded-3xl bg-white py-1.5">
      {rows.map((row) => {
        if (row.kind === 'criteria') {
          // 지난 날짜부터 적용한 기준은 그날 0시라 시각은 안 붙임
          const isWholeDay = row.at.getTime() === startOfDay(row.at).getTime()
          return (
            <li key={`criteria-${row.criteria.version}`} className="px-4 py-2">
              {/* 이 줄 위 기록은 이전 기준, 아래 기록은 새 기준으로 비교 */}
              <div className="bg-grey-50 flex flex-col gap-1 rounded-2xl px-3.5 py-2.5">
                <span className="text-grey-700 text-sm leading-normal font-bold">
                  {isWholeDay ? '병원 기준 변경' : `${formatMeridiemTime(row.at)} 병원 기준 변경`}
                </span>
                <ul className="flex flex-col gap-0.5">
                  {row.changes.map((item) => (
                    <li
                      key={item.label}
                      className="text-caption text-grey-500 leading-normal font-medium"
                    >
                      {item.label} {item.from} → {item.to}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        }

        const time = (
          <time dateTime={row.at.toISOString()} className="text-body-3 text-grey-400">
            {formatTime(row.at)}
          </time>
        )

        if (row.kind === 'meal') {
          return (
            <li key={row.meal.id}>
              <button
                type="button"
                disabled={!onSelectMeal}
                className="flex w-full items-center gap-2.5 px-4 py-3 text-left disabled:cursor-default"
                onClick={() => onSelectMeal?.(row.meal)}
              >
                {time}
                <img
                  src={row.meal.type === 'snack' ? iconSnackSm : iconMealSm}
                  alt=""
                  width={16}
                  height={16}
                />
                <span className="text-grey-800 min-w-0 flex-1 truncate text-sm leading-normal font-medium">
                  {formatMealLabel(row.meal, foods)}
                </span>
              </button>
            </li>
          )
        }

        if (row.kind === 'insulin') {
          return (
            <li key={row.insulin.id}>
              <button
                type="button"
                disabled={!onSelectInsulin}
                className="flex w-full items-center gap-2.5 px-4 py-3 text-left disabled:cursor-default"
                onClick={() => onSelectInsulin?.(row.insulin)}
              >
                {time}
                <img src={iconInsulin} alt="" width={16} height={16} />
                <span className="text-grey-800 min-w-0 flex-1 truncate text-sm leading-normal font-medium">
                  {formatInsulinLabel(row.insulin)}
                </span>
              </button>
            </li>
          )
        }

        const { record } = row
        // 잰 시각에 적용 중이던 기준으로 비교
        const criteria = getCriteriaAt(versions, new Date(record.measuredAt))
        const { note, isHigh } = getRecordNote(record, allMeals, criteria)

        return (
          <li key={record.id}>
            <button
              type="button"
              disabled={!onSelectRecord}
              className="flex w-full items-center gap-2.5 px-4 py-3 text-left disabled:cursor-default"
              onClick={() => onSelectRecord?.(record)}
            >
              {time}
              <img src={iconDropSm} alt="" width={16} height={16} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5">
                  <span className="text-grey-800 text-sm leading-normal font-bold">
                    {getSlotLabel(record.slot, record.mealType, criteria.postMealHours)}
                  </span>
                  {record.editedAt && (
                    <span className="text-caption text-grey-500 leading-normal font-medium">
                      수정됨
                    </span>
                  )}
                </span>
                {note && (
                  <span className="text-caption text-grey-500 leading-normal font-medium">
                    {note}
                  </span>
                )}
              </span>
              <span className="flex items-end gap-1">
                <span className={`text-title-3 ${isHigh ? 'text-red-500' : 'text-blue-500'}`}>
                  {formatGlucose(record)}
                </span>
                <span className="text-caption text-grey-400 leading-normal font-medium">mg/dL</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default RecordTimeline
