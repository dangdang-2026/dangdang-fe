type ReviewBarProps = {
  inTarget: number
  total: number
}

// Figma 상품 상세 · 혈당 후기 막대: 목표 안(노랑) · 목표보다 높음(회색)
function ReviewBar({ inTarget, total }: ReviewBarProps) {
  const ratio = total > 0 ? Math.min(1, inTarget / total) : 0
  return (
    <div aria-hidden className="flex h-2.5 gap-1">
      {ratio > 0 && (
        <span className="bg-primary/60 rounded-full" style={{ flexGrow: ratio, flexBasis: 0 }} />
      )}
      {ratio < 1 && (
        <span className="bg-grey-300 rounded-full" style={{ flexGrow: 1 - ratio, flexBasis: 0 }} />
      )}
    </div>
  )
}

export default ReviewBar
