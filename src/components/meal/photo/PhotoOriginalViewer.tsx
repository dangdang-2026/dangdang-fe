import { useEffect } from 'react'
import iconCloseWhite from '@/assets/icons/meal/close-white.svg'
import { useBackToClose } from '@/hooks/useBackToClose'

// 사진 속 번호 위치(0~1). 원본 전체에 그대로 찍음
type Mark = { id: string; number: number; point: { x: number; y: number } }

type PhotoOriginalViewerProps = {
  photoUrl: string
  marks: Mark[]
  // 번호를 누르면 그 그릇 확인으로
  onPick: (id: string) => void
  onClose: () => void
}

// 한상 사진을 원본 비율 그대로 크게 보여 줌. 인라인은 꽉 차게 잘라 보여 주니 여기선 안 잘린 전체와 번호를 봄
function PhotoOriginalViewer({ photoUrl, marks, onPick, onClose }: PhotoOriginalViewerProps) {
  // 안드로이드 뒤로 키는 화면 대신 이 보기만 닫음
  useBackToClose(onClose)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="원본 사진"
      className="animate-fade-in fixed inset-0 z-70 flex items-center justify-center bg-black/90 motion-reduce:animate-none"
    >
      <button type="button" aria-label="닫기" className="absolute inset-0" onClick={onClose} />
      {/* 래퍼가 사진 크기에 맞춰져 번호를 비율(%)로 제자리에 놓음 */}
      <div className="relative">
        <img
          src={photoUrl}
          alt="찍은 식사 사진 원본"
          className="block max-h-[82dvh] max-w-[92vw] rounded-2xl"
        />
        {marks.map((mark) => (
          <button
            key={mark.id}
            type="button"
            aria-label={`${mark.number}번 그릇 확인`}
            className="bg-primary text-body-3 text-grey-900 absolute flex size-7 -translate-1/2 items-center justify-center rounded-full border-2 border-white leading-none font-bold"
            style={{ left: `${mark.point.x * 100}%`, top: `${mark.point.y * 100}%` }}
            onClick={() => onPick(mark.id)}
          >
            {mark.number}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label="닫기"
        className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-black/40"
        onClick={onClose}
      >
        <img src={iconCloseWhite} alt="" width={24} height={24} />
      </button>
    </div>
  )
}

export default PhotoOriginalViewer
