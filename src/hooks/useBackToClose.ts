import { useEffect, useRef, useState } from 'react'

// 뒤로 키로 닫을 창 순서. 맨 위 창만 닫음
const layers: string[] = []
let seq = 0
// 창 기록까지 한꺼번에 뒤로 가는 중이면 닫힐 때 기록 걷기를 건너뜀
let leaving = false

const currentLayer = () => (window.history.state as { backLayer?: string } | null)?.backLayer

// 새로고침 전에 쌓인 창 기록은 지금 열린 창이 없으니 표시만 지움
if (currentLayer()) {
  const rest = { ...(window.history.state as Record<string, unknown>) }
  delete rest.backLayer
  window.history.replaceState(rest, '')
}

// 창 기록 위에서 다른 화면으로 갔다가 돌아오면 닫힌 창 기록은 건너뜀
window.addEventListener('popstate', () => {
  setTimeout(() => {
    leaving = false
  })
  const top = currentLayer()
  if (top && !layers.includes(top)) window.history.back()
})

// 화면을 뒤로 갈 때 창 기록만큼 더 가야 하는 칸 수. 부르면 닫힐 때 기록 걷기를 멈춤
export function leaveBackLayers() {
  if (!currentLayer()) return 0
  leaving = true
  return Math.max(layers.length, 1)
}

// 시트 · 확인창이 열린 동안 기록을 하나 쌓아 뒤로 키(안드로이드 · 브라우저)는 창만 닫게
export function useBackToClose(onClose: () => void) {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const [id] = useState(() => `layer-${++seq}`)

  useEffect(() => {
    layers.push(id)
    // StrictMode로 다시 붙을 땐 그대로, 방금 닫힌 창 기록이 남아 있으면 그 자리에 바꿔 씀
    const top = currentLayer()
    if (top !== id) {
      const state = { ...window.history.state, backLayer: id }
      if (top && !layers.includes(top)) window.history.replaceState(state, '')
      else window.history.pushState(state, '')
    }
    const handlePop = () => {
      if (layers.at(-1) !== id || currentLayer() === id) return
      onCloseRef.current()
    }
    window.addEventListener('popstate', handlePop)
    return () => {
      layers.splice(layers.indexOf(id), 1)
      window.removeEventListener('popstate', handlePop)
      // 버튼으로 닫았으면 쌓은 기록을 걷음. 다른 화면으로 갔거나 다시 붙었으면 그대로
      setTimeout(() => {
        if (!leaving && !layers.includes(id) && currentLayer() === id) window.history.back()
      })
    }
  }, [id])
}
