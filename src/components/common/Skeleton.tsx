import { useDelayedFlag } from '@/hooks/useDelayedFlag'

type SkeletonBarProps = {
  className?: string
}

// Figma 스켈레톤 막대(grey-100 · 6px 둥글게). 크기는 className으로
export function SkeletonBar({ className = '' }: SkeletonBarProps) {
  return (
    <span
      aria-hidden
      className={`bg-grey-100 block animate-pulse rounded-md motion-reduce:animate-none ${className}`}
    />
  )
}

type SkeletonListProps = {
  // 화면 읽기 프로그램에 읽어 줄 말. 예: 글을 불러오는 중이에요
  label: string
  rows?: number
  // 줄마다 카드 테두리(목록 카드 모양)
  card?: boolean
  // 1초 넘게 걸릴 때만 보이기. 부모가 이미 기다렸으면 false
  delay?: boolean
  className?: string
}

// Figma 스켈레톤 줄 목록: 줄마다 제목 막대 + 설명 막대
export function SkeletonList({
  label,
  rows = 3,
  card = false,
  delay = true,
  className = '',
}: SkeletonListProps) {
  const late = useDelayedFlag(delay)
  const visible = !delay || late

  return (
    <div role="status" aria-label={label} className={`flex flex-col gap-2 ${className}`}>
      {visible &&
        Array.from({ length: rows }, (_, index) => (
          <div
            key={index}
            className={`flex flex-col gap-2 px-4.5 py-4 ${card ? 'border-grey-100 rounded-2xl border bg-white' : ''}`}
          >
            <SkeletonBar className="h-4 w-2/5" />
            <SkeletonBar className="h-3 w-3/5" />
          </div>
        ))}
    </div>
  )
}
