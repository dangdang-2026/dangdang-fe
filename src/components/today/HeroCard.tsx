import AllDoneHero from '@/components/today/hero/AllDoneHero'
import BeforeMealHero from '@/components/today/hero/BeforeMealHero'
import DayEndHero from '@/components/today/hero/DayEndHero'
import EatingHero from '@/components/today/hero/EatingHero'
import EatingOpenHero from '@/components/today/hero/EatingOpenHero'
import FirstDayHero from '@/components/today/hero/FirstDayHero'
import MeasureTimeHero from '@/components/today/hero/MeasureTimeHero'
import OverdueHero from '@/components/today/hero/OverdueHero'
import SavedHero from '@/components/today/hero/SavedHero'
import type { Meal } from '@/types/glucose'
import type { HeroState } from '@/utils/glucose'

type HeroCardProps = {
  state: HeroState
  now: Date
  postMealHours: number | null
  onStartMeal: () => void
  onInputGlucose: () => void
  onSkipMeal: (mealId: string) => void
  onWriteMeal: (meal: Meal) => void
  // 식사 중 카드에서 시작 시각 고치기
  onEditMealStart: (meal: Meal) => void
  // 하루 정리에서 비어 있는 식후 측정 채우기
  onFillMissed: (meal: Meal, dueAt: Date) => void
  // 측정 알림 10분 뒤 다시
  onSnooze: (mealId: string) => void
}

// 기록·식사 상태에 따라 히어로 카드 한 장만 표시
function HeroCard({
  state,
  now,
  postMealHours,
  onStartMeal,
  onInputGlucose,
  onSkipMeal,
  onWriteMeal,
  onEditMealStart,
  onFillMissed,
  onSnooze,
}: HeroCardProps) {
  switch (state.kind) {
    case 'first-day':
      return <FirstDayHero postMealHours={postMealHours} onStartMeal={onStartMeal} />
    case 'before-meal':
      return (
        <BeforeMealHero
          postMealHours={postMealHours}
          nextMeal={state.nextMeal}
          lastRecord={state.lastRecord}
          onStartMeal={onStartMeal}
        />
      )
    case 'eating':
      return (
        <EatingHero
          postMealHours={postMealHours}
          meal={state.meal}
          dueAt={state.dueAt}
          now={now}
          onWriteMeal={() => onWriteMeal(state.meal)}
          onEditStart={() => onEditMealStart(state.meal)}
        />
      )
    case 'eating-open':
    case 'eating-free':
      return (
        <EatingOpenHero
          meal={state.meal}
          free={state.kind === 'eating-free'}
          postMealHours={postMealHours}
          onWriteMeal={() => onWriteMeal(state.meal)}
          onEditStart={() => onEditMealStart(state.meal)}
        />
      )
    case 'measure-time':
      return (
        <MeasureTimeHero
          postMealHours={postMealHours}
          meal={state.meal}
          dueAt={state.dueAt}
          onInputGlucose={onInputGlucose}
          onSnooze={() => onSnooze(state.meal.id)}
        />
      )
    case 'overdue':
      return (
        <OverdueHero
          postMealHours={postMealHours}
          dueAt={state.dueAt}
          now={now}
          onInputGlucose={onInputGlucose}
          onSkipMeal={() => onSkipMeal(state.meal.id)}
        />
      )
    case 'all-done':
      return (
        <AllDoneHero
          postMealHours={postMealHours}
          count={state.count}
          complete={state.complete}
        />
      )
    case 'day-end':
      return (
        <DayEndHero
          postMealHours={postMealHours}
          meal={state.meal}
          onFill={() => onFillMissed(state.meal, state.dueAt)}
        />
      )
    case 'saved':
      return (
        <SavedHero
          postMealHours={postMealHours}
          record={state.record}
          nextMeal={state.nextMeal}
          onStartMeal={onStartMeal}
        />
      )
  }
}

export default HeroCard
