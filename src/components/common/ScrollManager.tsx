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
    if (navType === 'POP') {
      // 뒤로/앞으로: 저장해 둔 위치로(없으면 맨 위)
      window.scrollTo(0, positions.get(key) ?? 0)
    } else if (pathname !== prevPathname.current) {
      // 새 페이지로 이동: 맨 위로
      window.scrollTo(0, 0)
    }
    prevPathname.current = pathname
    // 이 페이지를 떠날 때 현재 스크롤을 저장(복원 레이아웃 전에 실행됨)
    return () => {
      positions.set(key, window.scrollY)
    }
  }, [key, pathname, navType])

  return null
}

export default ScrollManager
