import { useNavigate } from 'react-router'
import { leaveBackLayers } from '@/hooks/useBackToClose'

// 앱 안에서 왔으면 이전 화면, 바로 열었으면 fallback으로
export function useGoBack(fallback: string) {
  const navigate = useNavigate()
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    // 시트가 열린 채 돌아가면 시트 기록만큼 더 뒤로
    if (idx > 0) navigate(-1 - leaveBackLayers())
    else navigate(fallback, { replace: true })
  }
}
