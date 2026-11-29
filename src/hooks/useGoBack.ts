import { useNavigate } from 'react-router'
import { leaveBackLayers } from '@/hooks/useBackToClose'

// 앱 안에서 왔으면 이전 화면, 바로 열었으면 fallback으로
export function useGoBack(fallback: string) {
  const navigate = useNavigate()
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    // 시트 · 확인창이 열린 채 돌아가면 그 기록만큼 더 뒤로
    const layers = leaveBackLayers()
    if (idx > 0) navigate(-1 - layers)
    else if (layers === 0) navigate(fallback, { replace: true })
    else {
      // 창 기록을 걷어 낸 뒤 이 화면 자리를 fallback으로 바꿈
      window.addEventListener('popstate', () => navigate(fallback, { replace: true }), {
        once: true,
      })
      window.history.go(-layers)
    }
  }
}
