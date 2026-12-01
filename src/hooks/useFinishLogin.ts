import { useNavigate } from 'react-router'
import { getMe } from '@/api/me'
import { syncPushSubscription } from '@/api/push'
import { ROUTES } from '@/constants/routes'
import type { AccountProfile } from '@/mocks/auth'
import { syncAiConsents } from '@/stores/useAiStore'
import { syncMyFoods } from '@/stores/useFoodStore'
import { useAuthStore, type LoginMethod } from '@/stores/useAuthStore'
import { syncBlocks, syncCommunityProfile, syncRestriction } from '@/stores/useCommunityStore'
import { syncCriteria } from '@/stores/useCriteriaStore'
import { syncGlucose } from '@/stores/useGlucoseStore'
import { syncHospitals } from '@/stores/useHospitalStore'
import { syncMealGuide } from '@/stores/useMealGuideStore'
import { syncMealSettings } from '@/stores/useMealSettingsStore'
import { clearReports, getReportAccount, startReports, syncReports } from '@/stores/useReportStore'
import { syncQuestions, syncVisitNote, syncVisits } from '@/stores/useVisitStore'
import { syncInbox } from '@/stores/useInboxStore'
import { syncNotificationSettings } from '@/stores/useNotificationStore'
import { useOnboardingStore } from '@/stores/useOnboardingStore'
import {
  syncCareProfile,
  syncDueDate,
  syncPostpartum,
  useProfileStore,
} from '@/stores/useProfileStore'
import { beginDeviceClaim, claimDevice, DEMO_OWNER_ID, endDeviceClaim } from '@/utils/deviceOwner'

// 로그인·가입을 마치면 계정을 남기고, 서버 약관 동의 여부로 약관 화면 또는 홈으로
export function useFinishLogin() {
  const navigate = useNavigate()
  const completeOnboarding = useOnboardingStore((state) => state.complete)
  const resetOnboarding = useOnboardingStore((state) => state.reset)
  const updateProfile = useProfileStore((state) => state.updateProfile)
  const login = useAuthStore((state) => state.login)
  const setKakaoLinkOffer = useAuthStore((state) => state.setKakaoLinkOffer)

  return async (method: LoginMethod, email: string | null = null, profile?: AccountProfile) => {
    // method를 세팅하는 순간부터 claimDevice 전까지 미전송 전송을 막음(앞 계정 기록 보호)
    beginDeviceClaim()
    login({ method, email })
    // 앞 계정의 지난 리포트가 남지 않게. 서버 목록을 못 받아도 비어 있음
    clearReports()
    // 데모 계정은 설정을 마친 상태로 계정 정보를 넣고 바로 홈으로
    if (profile) {
      // 앞 계정 기록이 남지 않게
      claimDevice(DEMO_OWNER_ID)
      endDeviceClaim()
      updateProfile({
        ...profile,
        hospitalized: false,
        paused: false,
        checkRemindAt: null,
        postpartumChecks: [],
      })
      completeOnboarding()
      navigate(ROUTES.TODAY, { replace: true })
      return
    }
    try {
      const me = await getMe()
      // 못 보낸 리포트 저장은 이 계정 것일 때만 이어서 보냄
      startReports(me.userId)
      const reportAccount = getReportAccount()
      // 기기 주인을 이 계정으로. 다른 계정 기록이면 받기 전에 비움
      const owned = claimDevice(me.userId)
      // 소유 확인이 끝났으니 전송 허용(이후 전송은 이 계정 기록만)
      endDeviceClaim()
      // 입원 상태도 이 계정 값으로
      updateProfile({
        name: me.displayName,
        hospitalized: me.pregnancyState === 'HOSPITALIZED',
        paused: me.pregnancyState === 'PAUSED',
      })
      // 출산예정일 · 진단일 · 관리 모드 · 연락 메모도 서버 값으로
      syncDueDate(me, owned)
      void syncCareProfile(me, owned)
      // 카카오는 로그인 응답에 이메일이 없어 /me 값으로 채움
      if (!email && me.email) login({ method, email: me.email })
      // 이메일 로그인인데 카카오가 안 연결돼 있으면 오늘 화면에서 연결 권함. 방금 가입한 계정(약관 전)은 빼고
      setKakaoLinkOffer(
        method === 'email' && me.consentCompleted && me.loginMethods?.kakao === false,
      )
      // 식사 · 혈당 · 인슐린은 최근 31일을 서버 값으로. 다른 계정 기록은 claimDevice가 먼저 비움
      syncGlucose(me.userId).catch(() => {})
      // 내 음식도 이 계정 것으로. 기기에 남은 다른 계정 음식은 보내지 않음
      syncMyFoods(false).catch(() => {})
      // 알림함도 이 계정 알림으로. 다른 계정 알림이 남지 않게
      syncInbox().catch(() => {})
      // 다니는 병원도 이 계정 병원으로
      // 식사 안내 · 진료 일정 · 지난 진료 리포트도 이 계정 것으로. 병원 번호를 써서 병원 다음에
      syncHospitals()
        .catch(() => {})
        .then(() =>
          Promise.all(
            [
              syncMealGuide(false),
              // 병원을 받는 사이 다른 계정으로 로그인했으면 건너뜀
              reportAccount === getReportAccount() ? syncReports() : Promise.resolve(),
              syncVisits(false).then(() =>
                Promise.all([syncQuestions(false), syncVisitNote(false)]),
              ),
            ].map((job) => job.catch(() => {})),
          ),
        )
      // 커뮤니티 닉네임도 이 계정 닉네임으로
      syncCommunityProfile().catch(() => {})
      // 안 보기로 한 사람도 이 계정 목록으로
      syncBlocks().catch(() => {})
      // 이용 제한도 이 계정 값으로
      syncRestriction().catch(() => {})
      // 산후 모드(출산일 · 다시 물어볼 날)도 이 계정 값으로
      syncPostpartum(me.pregnancyState).catch(() => {})
      // 당당이 기록 보기 동의도 이 계정 값으로
      syncAiConsents().catch(() => {})
      // 양 적는 방식(인분 · 그램)도 이 계정 값으로
      syncMealSettings().catch(() => {})
      // 알림 설정도 이 계정 값으로. 다른 계정 설정이 남지 않게
      const settingsSynced = syncNotificationSettings().catch(() => {})
      // 약관 전이면 새 계정이거나 설정을 안 마친 계정. 기기에 남은 다른 계정 설정은 비움
      if (!me.consentCompleted) {
        resetOnboarding()
        navigate(ROUTES.ONBOARDING_TERMS, { replace: true })
        return
      }
      // 알림 설정을 받은 뒤 측정 알림이 켜져 있으면 이 기기를 구독 등록
      void settingsSynced.then(syncPushSubscription)
      // 병원 기준은 서버 값으로. 두 번 못 받으면 첫 설정으로 보내지 않고 로그인 실패(기준 중복 저장 방지)
      const criteria = await syncCriteria().catch(() => syncCriteria())
      // 서버에 기준이 있으면 다른 기기에서 설정을 마친 계정
      if (criteria.versions.length > 0) {
        completeOnboarding(criteria.startedAt ?? undefined)
        navigate(ROUTES.TODAY, { replace: true })
        return
      }
      // 기준이 없으면 기기에 남은 다른 계정 설정은 비우고 측정 시점부터
      resetOnboarding()
      navigate(ROUTES.ONBOARDING_TIMING, { replace: true })
    } catch (error) {
      // getMe 전에 실패해 플래그가 남지 않게 해제
      endDeviceClaim()
      // 내 정보 · 기준을 못 받으면 로그인을 풀고 화면이 실패 안내
      useAuthStore.getState().logout()
      throw error
    }
  }
}
