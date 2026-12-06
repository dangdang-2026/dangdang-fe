import { Navigate, Outlet } from 'react-router'
import { ROUTES } from '@/constants/routes'
import { useAuthStore } from '@/stores/useAuthStore'
import { useOnboardingStore } from '@/stores/useOnboardingStore'

// 로그인 안 했으면 서비스 소개로, 로그인했는데 첫 진입 설정을 안 마쳤으면 이어서 설정으로
function OnboardingGate() {
  const loggedIn = useAuthStore((state) => state.account !== null)
  const completed = useOnboardingStore((state) => state.completed)
  // 약관 저장이 끝나면 aiSaved가 생김. 그 뒤엔 측정 시점부터 이어서
  const consentSaved = useOnboardingStore((state) => state.aiSaved !== undefined)
  if (!loggedIn) return <Navigate to={ROUTES.ONBOARDING} replace />
  if (!completed) {
    return (
      <Navigate to={consentSaved ? ROUTES.ONBOARDING_TIMING : ROUTES.ONBOARDING_TERMS} replace />
    )
  }
  return <Outlet />
}

export default OnboardingGate
