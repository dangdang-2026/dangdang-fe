import { useEffect, useState } from 'react'

// 스켈레톤은 1초 넘게 걸릴 때만. 빨리 오면 깜빡이지 않게
export const SKELETON_DELAY_MS = 1000

// active가 ms 넘게 이어질 때만 true. 끝나면 바로 false
export function useDelayedFlag(active: boolean, ms = SKELETON_DELAY_MS) {
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => setLate(true), ms)
    return () => {
      window.clearTimeout(timer)
      setLate(false)
    }
  }, [active, ms])

  return active && late
}
