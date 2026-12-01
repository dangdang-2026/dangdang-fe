type SwitchProps = {
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
  // 작은 토글 40x24. 예: 카메라 사진첩 저장
  small?: boolean
  // 끌 수 없을 때(상위 알림이 꺼져 있음 등)
  disabled?: boolean
}

// Figma toggle 50x30 · 작은 토글 40x24
function Switch({ checked, label, onChange, small = false, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`relative shrink-0 rounded-full transition-colors ${small ? 'h-6 w-10' : 'h-7.5 w-12.5'} ${
        checked ? 'bg-primary' : 'bg-grey-300'
      } ${disabled ? 'opacity-40' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span
        className={`absolute top-0.5 left-0.5 rounded-full bg-white shadow-sm transition-transform ${
          small ? 'size-5' : 'size-6.5'
        } ${checked ? (small ? 'translate-x-4' : 'translate-x-5') : ''}`}
      />
    </button>
  )
}

export default Switch
