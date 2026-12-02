import iconDrop from '@/assets/icons/quick/drop.svg'
import iconInsulin from '@/assets/icons/quick/insulin.svg'
import iconMeal from '@/assets/icons/quick/meal.svg'
import iconPhone from '@/assets/icons/quick/phone.svg'
import iconSnack from '@/assets/icons/shop/snack.svg'

type QuickActionsProps = {
  onInputGlucose: () => void
  onStartMeal: () => void
  onInsulin: () => void
  onContactMemo: () => void
  onSnack: () => void
  // 인슐린 함께 모드일 때만 인슐린 칸 표시
  insulinMode?: boolean
}

// Figma 오늘 바로가기: 혈당·식사·(인슐린)·연락 메모·간식. 인슐린은 인슐린 함께 모드만, 리포트는 진료 탭·마이에서
function QuickActions({
  onInputGlucose,
  onStartMeal,
  onInsulin,
  onContactMemo,
  onSnack,
  insulinMode = false,
}: QuickActionsProps) {
  const actions = [
    { icon: iconDrop, label: '혈당 입력', onClick: onInputGlucose },
    { icon: iconMeal, label: '식사 적기', onClick: onStartMeal },
    ...(insulinMode ? [{ icon: iconInsulin, label: '인슐린', onClick: onInsulin }] : []),
    { icon: iconPhone, label: '연락 메모', onClick: onContactMemo },
    { icon: iconSnack, label: '간식', onClick: onSnack },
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
