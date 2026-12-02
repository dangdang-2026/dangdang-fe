import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

// 히스토리 항목(key)별 스크롤 위치. 뒤로/앞으로 갈 때 복원
const positions = new Map<string, number>()

// 페이지 이동 시 window 스크롤을 공통으로 관리
// - 새 페이지(PUSH)로 이동: 맨 위로
// - 뒤로/앞으로(POP): 이전 스크롤 위치 복원
// - 같은 경로에서 쿼리만 바뀌면: 그대로 둠
function ScrollManager() {
  const { key, pathname } = useLocation()
  const navType = useNavigationType()
  // 직전 페이지 경로(쿼리만 바뀐 건지 판단)
  const prevPathname = useRef(pathname)

  // 브라우저 자동 스크롤 복원을 끄고 직접 관리
  useEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => {
      history.scrollRestoration = previous
    }
  }, [])

  useLayoutEffect(() => {
    let frame = 0
    let stopRetry = () => {}
    if (navType === 'POP') {
      // 뒤로/앞으로: 저장해 둔 위치로(없으면 맨 위)
      const target = positions.get(key) ?? 0
      let tries = 0
      let cancelled = false
      // 사용자가 직접 스크롤하면 복원 재시도를 멈춰 조작과 충돌하지 않게
      const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])
      const cancel = () => {
        cancelled = true
        if (frame) cancelAnimationFrame(frame)
      }
      const onKey = (event: KeyboardEvent) => {
        if (scrollKeys.has(event.key)) cancel()
      }
      // scrollTo가 내는 scroll 이벤트는 제외하고, 실제 입력(휠·터치·스크롤 키)만 감지
      window.addEventListener('wheel', cancel, { passive: true })
      window.addEventListener('touchstart', cancel, { passive: true })
      window.addEventListener('keydown', onKey)
      stopRetry = () => {
        window.removeEventListener('wheel', cancel)
        window.removeEventListener('touchstart', cancel)
        window.removeEventListener('keydown', onKey)
      }
      const restore = () => {
        if (cancelled) return
        window.scrollTo(0, target)
        // 목록 데이터가 아직 안 와 화면이 짧으면 좌표가 잘리므로, 길어질 때까지 몇 프레임 더 시도
        if (Math.abs(window.scrollY - target) > 1 && tries++ < 50) {
          frame = requestAnimationFrame(restore)
        } else {
          stopRetry()
        }
      }
      restore()
    } else if (pathname !== prevPathname.current) {
      // 새 페이지로 이동: 맨 위로
      window.scrollTo(0, 0)
    }
    prevPathname.current = pathname
    // 이 페이지를 떠날 때 현재 스크롤을 저장(복원 레이아웃 전에 실행됨)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      stopRetry()
      positions.set(key, window.scrollY)
    }
  }, [key, pathname, navType])

  return null
}

export default ScrollManager
