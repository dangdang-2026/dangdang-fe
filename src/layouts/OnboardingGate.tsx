import { Navigate, Outlet } from 'react-router'
import { ROUTES } from '@/constants/routes'
import { useAuthStore } from '@/stores/useAuthStore'
import { useOnboardingStore } from '@/stores/useOnboardingStore'

// 로그인 안 했거나 첫 진입 설정을 안 마쳤으면 서비스 소개로. 이 기기에서 약관까지 마쳤으면 이어서 설정으로
function OnboardingGate() {
  const loggedIn = useAuthStore((state) => state.account !== null)
  const completed = useOnboardingStore((state) => state.completed)
  // 약관 저장이 끝나면 aiSaved가 생김
  const consentSaved = useOnboardingStore((state) => state.aiSaved !== undefined)
  if (loggedIn && !completed && consentSaved) {
    return <Navigate to={ROUTES.ONBOARDING_TIMING} replace />
  }
  if (!loggedIn || !completed) return <Navigate to={ROUTES.ONBOARDING} replace />
  return <Outlet />
}

export default OnboardingGate
