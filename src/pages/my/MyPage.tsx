import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { logoutFromServer } from '@/api/auth'
import { clearPendingKakao } from '@/utils/kakaoPending'
import { unsubscribePush } from '@/api/push'
import { getShoppingSummary } from '@/api/shop'
import iconBell from '@/assets/icons/my/bell.svg'
import iconChevronDark from '@/assets/icons/my/chevron-dark.svg'
import iconMenuAi from '@/assets/icons/my/menu-ai.svg'
import iconMenuBell from '@/assets/icons/my/menu-bell.svg'
import iconMenuClock from '@/assets/icons/my/menu-clock.svg'
import iconMenuCommunity from '@/assets/icons/my/menu-community.svg'
import iconMenuData from '@/assets/icons/my/menu-data.svg'
import iconMenuExternal from '@/assets/icons/my/menu-external.svg'
import iconMenuFood from '@/assets/icons/my/menu-food.svg'
import iconMenuHeart from '@/assets/icons/my/menu-heart.svg'
import iconMenuHelp from '@/assets/icons/my/menu-help.svg'
import iconMenuHospital from '@/assets/icons/my/menu-hospital.svg'
import iconMenuTarget from '@/assets/icons/my/menu-target.svg'
import iconMenuTerms from '@/assets/icons/my/menu-terms.svg'
import iconReport from '@/assets/icons/my/report.svg'
import iconChevron from '@/assets/icons/nav-next.svg'
import profileBody from '@/assets/images/dangdang/profile-body.svg'
import profileFace from '@/assets/images/dangdang/profile-face.svg'
import LogoutSheet from '@/components/my/LogoutSheet'
import ProductReviewToggle from '@/components/meal/ProductReviewToggle'
import MyMenuGroup from '@/components/my/MyMenuGroup'
import { ROUTES } from '@/constants/routes'
import { useCriteria } from '@/hooks/useCriteria'
import { useNow } from '@/hooks/useNow'
import { usePrimaryHospital } from '@/hooks/usePrimaryHospital'
import { useAiStore } from '@/stores/useAiStore'
import { useHospitalStore } from '@/stores/useHospitalStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useFoodStore } from '@/stores/useFoodStore'
import { useMealSettingsStore } from '@/stores/useMealSettingsStore'
import { useNotificationStore } from '@/stores/useNotificationStore'
import { countUnsentGlucose, sendUnsentGlucose, useGlucoseStore } from '@/stores/useGlucoseStore'
import { CARE_MODE_LABEL, useProfileStore } from '@/stores/useProfileStore'
import { useVisitStore } from '@/stores/useVisitStore'
import { leaveAfterLogout } from '@/utils/auth'
import { getPregnancyAge } from '@/utils/pregnancy'
import { formatSinceDelivery } from '@/utils/postpartum'
import { getVisitStatus } from '@/utils/visit'
import { formatDuration } from '@/utils/criteria'
import { formatMeridiemTime, parseDateKey } from '@/utils/date'

const APP_VERSION = '1.0.0'
// 로그아웃 전 못 보낸 식사를 보내며 기다리는 최대 시간
const SEND_UNSENT_MS = 3000

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// 예: 10월 19일(월)
const formatVisitDay = (at: Date) =>
  `${at.getMonth() + 1}월 ${at.getDate()}일(${WEEKDAYS[at.getDay()]})`

// Figma M-01 마이 메인
function MyPage() {
  const hospital = usePrimaryHospital()
  const hospitals = useHospitalStore((state) => state.hospitals)
  const aiPhoto = useAiStore((state) => !!state.photo?.agreed)
  // 당당이는 해외로 보내기만 있으면 일반 질문을 쓸 수 있어 켜짐으로
  const aiChat = useAiStore((state) => !!state.overseas?.agreed)
  const navigate = useNavigate()
  const now = useNow()
  const { name, dueDate, deliveryDate, careMode } = useProfileStore()
  const portionUnit = useMealSettingsStore((state) => state.portionUnit)
  const criteria = useCriteria()
  const myFoodCount = useFoodStore((state) => state.myFoods.length)
  const nextVisitAt = useVisitStore((state) => state.nextVisitAt)
  const visitCareSiteId = useVisitStore((state) => state.visitCareSiteId)
  const hideOnLockScreen = useNotificationStore((state) => state.hideOnLockScreen)
  const logout = useAuthStore((state) => state.logout)
  const [logoutSheet, setLogoutSheet] = useState(false)
  // 로그아웃하면 사라지는 못 보낸 기록 수. 보내지면 시트 안내도 바로 바뀜
  const unsentCount = useGlucoseStore(countUnsentGlucose)
  const [loggingOut, setLoggingOut] = useState(false)
  const [shopping, setShopping] = useState<{ likedCount: number; recentCount: number } | null>(null)

  // 쇼핑 메뉴 숫자. 못 받으면 숫자 없이
  useEffect(() => {
    let stale = false
    getShoppingSummary()
      .then((summary) => {
        if (!stale) setShopping(summary)
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [])

  const age = getPregnancyAge(dueDate, now)
  // 홈과 같은 기준: 출산일이 있으면 산후 라벨, 없으면 임신 주수. 화면마다 따로 계산하지 않음
  const delivered = deliveryDate ? parseDateKey(deliveryDate) : null
  const stageLabel = delivered
    ? formatSinceDelivery(delivered, now)
    : age
      ? `임신 ${age.weeks}주 ${age.days}일 · 출산까지 ${age.daysToDue}일`
      : '출산예정일을 적어 주세요'
  const visit = getVisitStatus(nextVisitAt, now)
  // 다음 진료 일정의 병원. 없으면 대표 병원 이름으로
  const visitHospital = visitCareSiteId
    ? (hospitals.find((item) => item.id === visitCareSiteId)?.name ?? hospital.name)
    : hospital.name
  // 리치 배너 문구: 다가오는 진료는 날짜·시각·D-day, 오늘은 시각·D-DAY, 없으면 등록 안내
  const visitBanner =
    visit.kind === 'upcoming'
      ? {
          top: `다음 진료 · ${visitHospital}`,
          main: `${formatVisitDay(visit.at)} ${formatMeridiemTime(visit.at)}`,
          badge: `D-${visit.dDay}`,
        }
      : visit.kind === 'today'
        ? {
            top: `오늘 진료 · ${visitHospital}`,
            main: formatMeridiemTime(visit.at),
            badge: 'D-DAY',
          }
        : { top: '다음 진료', main: '일정을 등록해 주세요', badge: null }
  // Figma M-01 바로가기 4칸
  const shortcuts = [
    { icon: iconMenuTarget, label: '병원 기준', onClick: () => navigate(ROUTES.MY_CRITERIA) },
    { icon: iconMenuBell, label: '알림', onClick: () => navigate(ROUTES.MY_NOTIFICATIONS) },
    { icon: iconMenuFood, label: '내 음식', onClick: () => navigate(ROUTES.MY_FOODS) },
    { icon: iconReport, label: '리포트', onClick: () => navigate(ROUTES.VISIT_REPORT) },
  ]

  // 예: 산부인과 · 내분비내과 2곳
  const departments = [...new Set(hospitals.map((item) => item.department))]
  const hospitalSummary =
    hospitals.length === 0 ? hospital.name : `${departments.join(' · ')} ${hospitals.length}곳`
  // 예: 사진 찾기 · 당당이 켜짐 / 모두 꺼짐
  const aiOn = [aiPhoto && '사진 찾기', aiChat && '당당이'].filter(Boolean)
  const aiSummary = aiOn.length > 0 ? `${aiOn.join(' · ')} 켜짐` : '사진 찾기 · 당당이 꺼짐'

  const criteriaSummary = [
    criteria.postMealHours ? `식후 ${formatDuration(criteria.postMealHours)}` : '측정 시점 모름',
    criteria.targets.postMeal !== null
      ? `목표 ${criteria.targets.postMeal} mg/dL 미만`
      : '목표 없음',
  ].join(' · ')

  return (
    <main className="relative pb-6">
      {/* 탭 화면 전체 회색 배경 */}
      <div
        aria-hidden
        className="bg-grey-100 fixed inset-y-0 left-1/2 -z-10 w-full max-w-107.5 -translate-x-1/2"
      />
      {/* 위쪽 노란 판 */}
      <div
        aria-hidden
        className="rounded-br-profile status-bar-bleed absolute inset-x-0 top-0 h-79 bg-yellow-300"
      />

      <header className="relative flex items-center justify-between px-5 pt-5.5">
        <h1 className="text-title-2 text-grey-900">마이</h1>
        <button
          type="button"
          aria-label="알림 설정"
          onClick={() => navigate(ROUTES.MY_NOTIFICATIONS)}
        >
          <img src={iconBell} alt="" width={24} height={24} />
        </button>
      </header>

      <button
        type="button"
        className="relative mt-5 flex items-center gap-1.5 pl-3.5 text-left"
        onClick={() => navigate(ROUTES.MY_PROFILE)}
      >
        <span aria-hidden className="relative size-31 shrink-0">
          <img src={profileBody} alt="" className="absolute top-2/15 left-7/40 max-w-none" />
          <img src={profileFace} alt="" width={124} height={124} className="absolute inset-0" />
        </span>
        <span className="flex flex-col items-start gap-1.5">
          <span className="text-grey-800 rounded-full bg-white/70 px-2 py-1 text-xs leading-snug font-bold">
            {CARE_MODE_LABEL[careMode]}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-t3 text-grey-900">{name ? `${name}님` : '내 정보'}</span>
            <img src={iconChevronDark} alt="" width={16} height={16} />
          </span>
          <span className="text-grey-800 text-sm leading-snug font-medium">{stageLabel}</span>
        </span>
      </button>

      <div className="relative mt-1 flex flex-col gap-3 px-4">
        {/* Figma M-01 다음 진료 리치 배너. 병원·날짜·시각·D-day */}
        <button
          type="button"
          className="rounded-banner flex items-center gap-3 bg-white py-4 pr-3.5 pl-4 text-left"
          onClick={() => navigate(ROUTES.VISIT)}
        >
          <span className="rounded-key flex size-11 shrink-0 items-center justify-center bg-yellow-50">
            <img src={iconMenuHospital} alt="" width={24} height={24} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
            <span className="text-t7 text-grey-600 font-medium">{visitBanner.top}</span>
            <span className="text-grey-900 truncate text-base font-bold">{visitBanner.main}</span>
          </span>
          {visitBanner.badge ? (
            <span className="bg-grey-900 shrink-0 rounded-full px-2.5 py-1 text-xs leading-normal font-bold text-white">
              {visitBanner.badge}
            </span>
          ) : (
            <img src={iconChevron} alt="" width={16} height={16} />
          )}
        </button>

        {/* Figma M-01 바로가기 4칸 */}
        <nav aria-label="바로가기" className="rounded-banner flex bg-white">
          {shortcuts.map((item) => (
            <button
              key={item.label}
              type="button"
              className="text-grey-700 flex flex-1 flex-col items-center gap-1.5 py-3.5 text-xs leading-normal font-medium"
              onClick={item.onClick}
            >
              <img src={item.icon} alt="" width={24} height={24} />
              {item.label}
            </button>
          ))}
        </nav>

        <MyMenuGroup
          title="내 관리"
          items={[
            {
              icon: iconMenuHospital,
              title: '다니는 병원',
              description: hospitalSummary,
              onClick: () => navigate(ROUTES.MY_HOSPITALS),
            },
            {
              icon: iconMenuTarget,
              title: '병원 기준 · 관리 모드',
              description: criteriaSummary,
              onClick: () => navigate(ROUTES.MY_CRITERIA),
            },
            {
              icon: iconMenuFood,
              title: '내 음식',
              description: `직접 추가한 음식 ${myFoodCount}개`,
              onClick: () => navigate(ROUTES.MY_FOODS),
            },
            {
              icon: iconMenuFood,
              title: '식사 기록 설정',
              description: `양 적는 방식 · ${portionUnit === 'GRAM' ? '그램' : '인분'}`,
              onClick: () => navigate(ROUTES.MY_MEAL_SETTINGS),
            },
          ]}
        />
        <MyMenuGroup
          title="쇼핑"
          items={[
            {
              icon: iconMenuHeart,
              title: '찜한 상품',
              description: shopping ? `저장해 둔 상품 ${shopping.likedCount}개` : '저장해 둔 상품',
              onClick: () => navigate(ROUTES.MY_LIKED),
            },
            {
              icon: iconMenuClock,
              title: '최근 본 상품',
              description: shopping ? `최근 7일 · ${shopping.recentCount}개` : '최근 7일',
              onClick: () => navigate(ROUTES.MY_RECENT),
            },
            {
              icon: iconMenuExternal,
              title: '판매처로 간 기록',
              description: '주문·배송은 판매처에서 확인해요',
              onClick: () => navigate(ROUTES.MY_VISITS),
            },
          ]}
        >
          {/* 상품을 고른 식사의 식후 혈당을 상품 후기에 보태기(동의). 간식 기록에서도 같은 값 */}
          <div className="border-grey-100 border-t py-3.5 pr-1">
            <ProductReviewToggle title="상품 혈당 후기에 보태기" />
          </div>
        </MyMenuGroup>
        <MyMenuGroup
          title="앱 설정"
          items={[
            {
              icon: iconMenuBell,
              title: '알림',
              description: `잠금화면 문구 가리기 ${hideOnLockScreen ? '켜짐' : '꺼짐'}`,
              onClick: () => navigate(ROUTES.MY_NOTIFICATIONS),
            },
            {
              icon: iconMenuAi,
              title: 'AI 설정',
              description: aiSummary,
              onClick: () => navigate(ROUTES.MY_AI),
            },
            {
              icon: iconMenuCommunity,
              title: '커뮤니티 설정',
              description: '닉네임 · 내 글 · 안 보는 사람',
              onClick: () => navigate(ROUTES.MY_COMMUNITY),
            },
            {
              icon: iconMenuData,
              title: '데이터 · 개인정보',
              description: '내 기록 PDF · 탈퇴',
              onClick: () => navigate(ROUTES.MY_DATA),
            },
          ]}
        />
        <MyMenuGroup
          title="도움"
          items={[
            { icon: iconMenuHelp, title: '문의하기', onClick: () => navigate(ROUTES.MY_CONTACT) },
            {
              icon: iconMenuTerms,
              title: '약관 · 고지',
              onClick: () => navigate(ROUTES.MY_TERMS),
            },
          ]}
        />

        <div className="text-t7 flex justify-between px-2 pt-1">
          <button
            type="button"
            className="text-grey-500 font-medium underline"
            onClick={() => {
              // 시트를 보는 동안 못 보낸 기록을 한 번 더 보내 봄
              void sendUnsentGlucose().catch(() => {})
              setLogoutSheet(true)
            }}
          >
            로그아웃
          </button>
          <span className="text-grey-400">당당 {APP_VERSION}</span>
        </div>
      </div>

      {logoutSheet && (
        <LogoutSheet
          unsentCount={unsentCount}
          onLogout={async () => {
            if (loggingOut) return
            setLoggingOut(true)
            // 로그아웃한 계정 알림이 이 기기로 안 오게. 쿠키가 있을 때 먼저 끊음
            await unsubscribePush().catch(() => {})
            // 못 보낸 식사는 기기 기록을 지우기 전에 한 번 보냄. 오래 걸리면 기다리지 않음
            await Promise.race([
              sendUnsentGlucose().catch(() => {}),
              new Promise((resolve) => window.setTimeout(resolve, SEND_UNSENT_MS)),
            ])
            try {
              await logoutFromServer()
            } catch {
              // 서버 로그아웃이 실패해도 기기에선 로그인 풂
            }
            // 받아 둔 카카오 토큰은 다음 사람 계정에 연결되지 않게 지움
            clearPendingKakao()
            logout()
            // 이 계정 기록은 기기에서 지우고 처음 화면으로 새로 열기(다시 로그인하면 서버에서 받음)
            leaveAfterLogout()
          }}
          onClose={() => setLogoutSheet(false)}
        />
      )}
    </main>
  )
}

export default MyPage
