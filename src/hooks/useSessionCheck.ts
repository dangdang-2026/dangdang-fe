import { useEffect } from 'react'
import { getMe } from '@/api/me'
import { syncPushSubscription } from '@/api/push'
import { syncAiConsents } from '@/stores/useAiStore'
import { syncMyFoods } from '@/stores/useFoodStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { syncBlocks, syncCommunityProfile, syncRestriction } from '@/stores/useCommunityStore'
import { syncCriteria } from '@/stores/useCriteriaStore'
import { sendUnsentGlucose, syncGlucose } from '@/stores/useGlucoseStore'
import { syncHospitals } from '@/stores/useHospitalStore'
import { syncMealGuide } from '@/stores/useMealGuideStore'
import { syncMealSettings } from '@/stores/useMealSettingsStore'
import { getReportAccount, startReports, syncReports } from '@/stores/useReportStore'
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
import { claimDevice, isDeviceClaimPending } from '@/utils/deviceOwner'
import { listenForConsentRestart, restartForConsent } from '@/utils/auth'

// 앱을 열 때 한 번 서버 로그인 확인. 스플래시 동안 뒤에서 돌아 기다리지 않음
export function useSessionCheck() {
  const method = useAuthStore((state) => state.account?.method)
  const login = useAuthStore((state) => state.login)
  const updateProfile = useProfileStore((state) => state.updateProfile)

  // 다른 탭에서 동의를 철회해 기록을 지우면 이 탭도 따라 지우고 가입 동의로
  useEffect(() => listenForConsentRestart(), [])

  // 다시 연결되거나 앱으로 돌아오면 기기에 둔 혈당·식사를 자동으로 보냄
  // (서버 다운·타임아웃은 online 이벤트가 안 떠서 앱 복귀 때도 보냄)
  useEffect(() => {
    if (!method) return
    // 로그인 중(claimDevice 전)엔 보내지 않음. 앞 계정 기록이 새 계정으로 가지 않게
    const flush = () => {
      if (isDeviceClaimPending()) return
      void sendUnsentGlucose()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') flush()
    }
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [method])

  useEffect(() => {
    if (!method) return
    getMe()
      .then((me) => {
        // 다른 기기에서 건강정보 동의를 철회했거나 문서가 바뀌었으면 가입 동의부터. 기록은 받지 않음
        if (!me.consentCompleted) {
          restartForConsent()
          return
        }
        // 기기 주인을 이 계정으로. 다른 계정 기록이면 먼저 비움
        const owned = claimDevice(me.userId)
        // 다른 기기에서 바꾼 입원 상태도 서버 값으로
        updateProfile({
          name: me.displayName,
          hospitalized: me.pregnancyState === 'HOSPITALIZED',
          paused: me.pregnancyState === 'PAUSED',
        })
        // 출산예정일 · 진단일 · 관리 모드 · 연락 메모도 서버 값으로
        syncDueDate(me, owned)
        void syncCareProfile(me, owned)
        // 이메일 채우기 전에 로그인한 카카오 계정도 열 때 채움
        login({ method, email: me.email })
        // 다른 계정이 남긴 못 보낸 리포트를 이 계정으로 보내지 않게 주인 확인
        startReports(me.userId)
        const reportAccount = getReportAccount()
        // 서버 알림 설정을 받은 뒤 측정 알림이 켜져 있으면 이 기기를 구독 등록
        syncNotificationSettings()
          .catch(() => {})
          .finally(syncPushSubscription)
        // 다른 기기에서 바꾼 병원 기준·식사·혈당 기록도 반영
        return Promise.all([
          // 서버에 기준이 있으면 다른 기기에서 설정을 마친 계정. 온보딩에 막혀 있던 기기도 풀림
          syncCriteria().then(({ versions, startedAt }) => {
            const onboarding = useOnboardingStore.getState()
            if (versions.length > 0 && !onboarding.completed) {
              onboarding.complete(startedAt ?? undefined)
            }
          }),
          syncGlucose(me.userId),
          syncMyFoods(),
          syncInbox(),
          // 식사 안내 받은 곳 · 진료 일정 병원 · 예전 리포트 병원 번호는 병원 목록이 있어야 해서 병원 다음에
          syncHospitals().finally(() =>
            Promise.all([
              syncMealGuide().catch(() => {}),
              syncVisits()
                .then(() => Promise.all([syncQuestions(), syncVisitNote()]))
                .catch(() => {}),
              // 그사이 다른 계정으로 로그인했으면 건너뜀
              reportAccount === getReportAccount() ? syncReports().catch(() => {}) : undefined,
            ]),
          ),
          syncCommunityProfile(),
          syncBlocks(),
          syncRestriction(),
          syncPostpartum(me.pregnancyState),
          syncAiConsents(),
          syncMealSettings(),
        ])
      })
      .catch(() => {
        // Refresh까지 만료면 인터셉터가 로그인 풂. 오프라인이면 기기 기록으로 계속 씀
      })
    // 열 때 한 번만. 로그인 방식이 바뀌는 건 로그인 화면에서 처리
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
