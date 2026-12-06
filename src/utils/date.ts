// 예: 10월 14일 수요일
export function formatMonthDayWeekday(date: Date) {
  return date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
}

// 예: 13:10
export function formatTime(date: Date) {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

// 예: 오전 10:30 / 오후 2:05
export function formatMeridiemTime(date: Date) {
  const hours = date.getHours()
  const meridiem = hours < 12 ? '오전' : '오후'
  const hour12 = hours % 12 || 12
  return `${meridiem} ${hour12}:${String(date.getMinutes()).padStart(2, '0')}`
}

// 두 날짜 사이 날 수(시각 무시)
export function diffInDays(from: Date, to: Date) {
  const DAY = 24 * 60 * 60 * 1000
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY)
}

// 예: 10/14
export function formatShortDate(date: Date) {
  return `${date.getMonth() + 1}/${date.getDate()}`
}

// 예: 10월 14일
export function formatMonthDay(date: Date) {
  return date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
}

export function isSameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString()
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// 일요일 시작 주
export function startOfWeek(date: Date) {
  return addDays(startOfDay(date), -date.getDay())
}

// 주간 띠 첫날. 일요일엔 이번 주가 오늘뿐이라 월요일 시작 7일(월~일)로 묶고, 과거·미래 주도 같은 월요일 시작으로 이어 감
export function getWeekStripStart(selected: Date, today: Date) {
  // 월요일 시작 주의 첫날. 일요일은 지난 월요일로
  if (today.getDay() === 0) return addDays(startOfDay(selected), -((selected.getDay() + 6) % 7))
  return startOfWeek(selected)
}

// 주간 띠 머리. 예: 10월 11일 – 17일 · 10월 25일 – 11월 1일
export function formatWeekLabel(weekStart: Date) {
  const end = addDays(weekStart, 6)
  const endLabel =
    end.getMonth() === weekStart.getMonth()
      ? `${end.getDate()}일`
      : `${end.getMonth() + 1}월 ${end.getDate()}일`
  return `${weekStart.getMonth() + 1}월 ${weekStart.getDate()}일 – ${endLabel}`
}

// URL 쿼리용 날짜 키. 예: 2026-10-14
export function toDateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// 그 날짜의 서버(한국) 0시. 기기 시간대가 달라도 서버가 묶는 하루 경계와 맞춤
export function toServerDayStart(date: Date) {
  return new Date(`${toDateKey(date)}T00:00:00+09:00`)
}

export function parseDateKey(key: string | null) {
  const match = key?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

export function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1)
}

// 달력 칸. 1일 앞 요일은 null로 채움
export function getMonthGrid(month: Date) {
  const first = startOfMonth(month)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const blanks: null[] = Array.from({ length: first.getDay() }, () => null)
  return [...blanks, ...Array.from({ length: days }, (_, index) => addDays(first, index))]
}

// 예: 2026년 10월 14일
export function formatKoreanDate(iso: string) {
  const date = new Date(iso)
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`
}
