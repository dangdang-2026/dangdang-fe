import { useEffect, useState } from 'react'
import { syncRange } from '@/stores/useGlucoseStore'
import { addDays, getWeekStripStart, parseDateKey, toDateKey } from '@/utils/date'

// 보는 주(주간 띠와 같은 7일, 오늘까지)의 혈당 · 식사 · 인슐린을 서버와 맞춤. 주가 바뀔 때마다 다시 받음
// 돌려주는 값: 그 주를 받는 중인지(스켈레톤용)
export function useWeekRecordsSync(selected: Date, today: Date) {
  const weekStart = getWeekStripStart(selected, today)
  const weekEnd = addDays(weekStart, 6)
  const from = toDateKey(weekStart)
  const to = toDateKey(weekEnd < today ? weekEnd : today)
  const key = `${from}|${to}`
  const [doneKey, setDoneKey] = useState<string | null>(null)

  useEffect(() => {
    const start = parseDateKey(from)
    const end = parseDateKey(to)
    if (!start || !end) return
    let stale = false
    // 실패하면 기기 기록 그대로 보여 줌
    syncRange(start, end)
      .catch(() => {})
      .finally(() => {
        if (!stale) setDoneKey(`${from}|${to}`)
      })
    return () => {
      stale = true
    }
  }, [from, to])

  return doneKey !== key
}
