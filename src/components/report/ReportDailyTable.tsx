import { MEASURE_SLOT_LABEL } from '@/utils/criteria'
import { formatMonthDay } from '@/utils/date'
import { formatGlucose } from '@/utils/glucose'
import { missedCellKey, REPORT_SLOT_KEYS, type Report } from '@/utils/report'

type ReportDailyTableProps = {
  report: Report
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// Figma C-06 화면의 날짜별 원값 표. 영수증 요약 아래에 바로 보여 줌(인쇄 표는 ReportDocument에 따로 있음)
function ReportDailyTable({ report }: ReportDailyTableProps) {
  // 자기 전은 기록이 있을 때만 열 추가
  const columns = report.slots.filter((slot) => REPORT_SLOT_KEYS.includes(slot.key))

  return (
    <section className="shadow-receipt flex flex-col gap-2.5 rounded-3xl bg-white px-5.5 py-5">
      <h2 className="text-t5 text-grey-900">날짜별 원값 (mg/dL)</h2>
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="border-grey-200 text-caption w-full border-collapse border text-center">
          <thead className="bg-grey-50">
            <tr>
              <th className="border-grey-200 text-grey-500 border px-1 py-1 font-bold">날짜</th>
              {columns.map((slot) => (
                <th
                  key={slot.key}
                  className="border-grey-200 text-grey-500 border px-1 py-1 font-bold"
                >
                  {/* 긴 라벨(아침 식후 1시간) 대신 짧게. 좁은 폭에서 두 줄로 줄바꿈 */}
                  {MEASURE_SLOT_LABEL[slot.key]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.days.map(({ date, cells }) => (
              <tr key={date.toISOString()}>
                <td className="border-grey-200 text-grey-600 border px-1 py-1 whitespace-nowrap">
                  {formatMonthDay(date)}({WEEKDAYS[date.getDay()]})
                </td>
                {columns.map((slot) => {
                  const cell = cells[slot.key]
                  return (
                    <td key={slot.key} className="border-grey-200 border px-1 py-1">
                      {cell ? (
                        <>
                          {/* 목표 밖은 ▲ + 굵게, 나중 입력은 * (색만으로 구분 안 함) */}
                          <span
                            className={
                              cell.isOutOfTarget ? 'text-grey-900 font-bold' : 'text-grey-800'
                            }
                          >
                            {cell.isOutOfTarget && '▲'}
                            {formatGlucose(cell.record)}
                            {cell.lateEntry && '*'}
                          </span>
                          {cell.marks.length > 0 && (
                            <span className="text-grey-500 block font-medium">
                              {cell.marks.join('·')}
                            </span>
                          )}
                        </>
                      ) : (
                        // 「–」는 재야 했는데 안 잰 빈칸만. 잴 때가 아니면 비워 둠
                        report.missedCells.has(missedCellKey(date, slot.key)) && (
                          <span className="text-grey-300">–</span>
                        )
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-grey-500 text-caption leading-normal">
        ▲ 굵은 숫자 = 목표 밖 · – = 빈칸 · * 나중 입력 = 측정 뒤 30분 넘어 적은 값
      </p>
    </section>
  )
}

export default ReportDailyTable
