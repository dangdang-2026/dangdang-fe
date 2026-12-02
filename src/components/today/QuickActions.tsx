import iconDrop from '@/assets/icons/quick/drop.svg'
import iconInsulin from '@/assets/icons/quick/insulin.svg'
import iconList from '@/assets/icons/quick/list.svg'
import iconMeal from '@/assets/icons/quick/meal.svg'
import iconSnack from '@/assets/icons/quick/snack.svg'

type QuickActionsProps = {
  onInputGlucose: () => void
  onStartMeal: () => void
  onSnack: () => void
  onOpenRecords: () => void
  onInsulin: () => void
  // 인슐린 함께 모드일 때만 인슐린 칸 표시
  insulinMode?: boolean
}

// 오늘 바로가기: 혈당·식사·간식·(인슐린)·기록. 인슐린은 인슐린 함께 모드만, 연락 메모는 높은 혈당 카드에서
function QuickActions({
  onInputGlucose,
  onStartMeal,
  onSnack,
  onOpenRecords,
  onInsulin,
  insulinMode = false,
}: QuickActionsProps) {
  const actions = [
    { icon: iconDrop, label: '혈당 입력', onClick: onInputGlucose },
    { icon: iconMeal, label: '식사 입력', onClick: onStartMeal },
    { icon: iconSnack, label: '간식', onClick: onSnack },
    ...(insulinMode ? [{ icon: iconInsulin, label: '인슐린', onClick: onInsulin }] : []),
    { icon: iconList, label: '기록', onClick: onOpenRecords },
  ]

  return (
    <nav aria-label="바로가기" className="flex justify-between px-2">
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className="text-grey-700 flex flex-col items-center gap-2 text-xs leading-normal font-medium"
          onClick={action.onClick}
        >
          <span className="shadow-quick rounded-full bg-white p-3.5">
            <img src={action.icon} alt="" width={24} height={24} />
          </span>
          {action.label}
        </button>
      ))}
    </nav>
  )
}

export default QuickActions
