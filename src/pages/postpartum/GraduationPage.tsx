import { Navigate, useLocation, useNavigate } from 'react-router'
import type { GraduationStats } from '@/api/pregnancy'
import iconArchive from '@/assets/icons/postpartum/archive-md.svg'
import DangdangAvatar from '@/components/common/DangdangAvatar'
import { ROUTES } from '@/constants/routes'
import { useSplashStore } from '@/stores/useSplashStore'

// Figma E-12 임신 중 관리 졸업 · E-12a·E-12b 등장. 지킨 것만 보여 주고 평가·연속 축하는 없음
function GraduationPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // 산후 홈에서 졸업한 뒤 서버가 준 숫자
  const graduation = (location.state as { graduation?: GraduationStats } | null)?.graduation
  // 주소로 바로 열면 스플래시가 덮으므로 걷힌 뒤에 등장
  const splashing = useSplashStore((state) => state.visible)

  const goHome = () => navigate(ROUTES.TODAY, { replace: true })

  if (!graduation) return <Navigate to={ROUTES.TODAY} replace />
  if (splashing) return <main className="min-h-dvh bg-white" />

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col items-center bg-white px-5 pt-4 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      {/* 등장 애니메이션을 기다리지 않고 산후 홈으로 */}
      <button type="button" className="text-t6 text-grey-500 self-end font-medium" onClick={goHome}>
        건너뛰기
      </button>

      <div className="animate-pop-in mt-18 motion-reduce:animate-none">
        <DangdangAvatar variant="done" />
      </div>

      <div className="animate-rise-in mt-5.5 flex flex-col items-center gap-5.5 text-center motion-reduce:animate-none">
        <h1 className="text-title-2 text-grey-900 leading-snug">고생 많으셨어요</h1>
        <p className="text-t6 text-grey-600 leading-relaxed">
          임신 중 혈당 관리를 마쳤어요.
          <br />
          이제 산후 검사 일정을 함께 챙겨요.
        </p>
      </div>

      <div className="animate-rise-in-late mt-5.5 flex w-full flex-1 flex-col gap-5.5 motion-reduce:animate-none">
        <span className="text-grey-900 self-center rounded-full bg-yellow-50 px-5 py-2.5 text-lg leading-snug font-bold">
          {graduation.keptMeasurements}번 기록 · {graduation.daysTogether}일
        </span>

        <p className="bg-grey-50 text-t7 text-grey-700 flex items-start gap-2 rounded-xl px-3.5 py-3 leading-relaxed">
          <img src={iconArchive} alt="" width={18} height={18} className="shrink-0" />
          임신 중 기록은 보관함에 그대로 남아 있어요. 측정·인슐린 알림은 멈췄어요.
        </p>

        {/* 출산 뒤 마음이 힘들 때 바로 걸 수 있게 */}
        <p className="text-t7 text-grey-700 mt-auto text-center font-medium">
          마음이 힘들 땐{' '}
          <a href="tel:109" className="font-bold text-blue-500 underline">
            109
          </a>{' '}
          ·{' '}
          <a href="tel:15770199" className="font-bold text-blue-500 underline">
            1577-0199
          </a>
        </p>

        <button
          type="button"
          className="bg-primary rounded-key -mt-2 py-4 text-base leading-snug font-bold text-white"
          onClick={goHome}
        >
          산후 홈으로
        </button>
      </div>
    </main>
  )
}

export default GraduationPage
