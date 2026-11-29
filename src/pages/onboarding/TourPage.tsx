import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import welcome from '@/assets/images/tour/welcome.svg'
import ChatbotButton from '@/components/common/ChatbotButton'
import TabBar from '@/components/common/TabBar'
import TourComplete from '@/components/tour/TourComplete'
import TourGlucoseSheet from '@/components/tour/TourGlucoseSheet'
import TourHomeStage from '@/components/tour/TourHomeStage'
import TourSpotlight from '@/components/tour/TourSpotlight'
import TourVisitStage from '@/components/tour/TourVisitStage'
import { ROUTES } from '@/constants/routes'
import { TOUR_STEPS } from '@/constants/tour'

// 환영 → 6단계 → 완료
type Phase = 'welcome' | number | 'done'

const hasTourGuard = () => !!(window.history.state as { tourGuard?: boolean } | null)?.tourGuard
const pushTourGuard = () =>
  window.history.pushState({ ...window.history.state, tourGuard: true }, '')

// 뒤로 키로 갈 앞 단계. 환영 화면이면 null(투어 끝내기)
function prevPhase(phase: Phase): Phase | null {
  if (phase === 'welcome') return null
  if (phase === 'done') return TOUR_STEPS.length - 1
  return phase === 0 ? 'welcome' : phase - 1
}

// Figma A-05a~A-05h 첫 진입 설정을 마친 뒤 한 번 보는 가이드 투어
function TourPage() {
  const navigate = useNavigate()
  const stageRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('welcome')
  const phaseRef = useRef(phase)
  useEffect(() => {
    phaseRef.current = phase
  }, [phase])
  const finishingRef = useRef(false)

  // 끝내면 쌓아 둔 기록을 걷고 오늘로 바꿔 씀. 오늘에서 뒤로 가도 투어로 안 돌아옴
  const finish = () => {
    if (!hasTourGuard()) return navigate(ROUTES.TODAY, { replace: true })
    finishingRef.current = true
    window.history.back()
  }

  // 뒤로 키(안드로이드 · 브라우저)는 끝낸 설정 화면 대신 투어 앞 단계로
  useEffect(() => {
    if (!hasTourGuard()) pushTourGuard()
    const handlePop = () => {
      const prev = prevPhase(phaseRef.current)
      if (finishingRef.current || prev === null) {
        navigate(ROUTES.TODAY, { replace: true })
        return
      }
      pushTourGuard()
      setPhase(prev)
    }
    window.addEventListener('popstate', handlePop)
    return () => window.removeEventListener('popstate', handlePop)
  }, [navigate])

  if (phase === 'welcome') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-5 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
        <button
          type="button"
          className="text-grey-700 self-end text-sm leading-snug font-medium"
          onClick={finish}
        >
          건너뛰기
        </button>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          {/* 톡 커졌다 자리 잡은 뒤 둥둥 */}
          <span className="animate-pop-in block motion-reduce:animate-none">
            <img src={welcome} alt="" className="animate-float motion-reduce:animate-none" />
          </span>
          <h1 className="text-grey-900 animate-rise-in mt-14.5 text-2xl leading-snug font-bold motion-reduce:animate-none">
            안녕하세요! 저는 당당이에요 👋
          </h1>
          <p className="text-grey-600 animate-rise-in mt-3.5 text-base leading-normal font-medium motion-reduce:animate-none">
            매일의 식사와 혈당 기록,
            <br />
            당당이가 함께 도와드릴게요.
          </p>
        </div>
        <button
          type="button"
          className="bg-primary text-subtitle-1 animate-rise-in-late h-14 rounded-xl leading-none text-white motion-reduce:animate-none"
          onClick={() => setPhase(0)}
        >
          시작하기
        </button>
      </main>
    )
  }

  const step = phase === 'done' ? null : TOUR_STEPS[phase]
  const stage = step?.stage ?? 'visit'

  return (
    <div className="mx-auto h-dvh w-full max-w-107.5 overflow-hidden">
      {/* 뒤 화면은 보여 주기만 하고 누를 수 없음 */}
      <div ref={stageRef} inert>
        {/* 홈 → 진료로 넘어갈 때 뒤 화면이 부드럽게 바뀜 */}
        <div
          key={stage === 'visit' ? 'visit' : 'home'}
          className="animate-fade-in motion-reduce:animate-none"
        >
          {stage === 'visit' ? (
            <TourVisitStage />
          ) : (
            <TourHomeStage eating={stage !== 'home-before'} />
          )}
        </div>
        {stage === 'glucose' && <TourGlucoseSheet />}
        <ChatbotButton />
        <TabBar activePath={stage === 'visit' ? ROUTES.VISIT : ROUTES.TODAY} />
      </div>

      {step && typeof phase === 'number' ? (
        <TourSpotlight
          rootRef={stageRef}
          step={step}
          index={phase}
          total={TOUR_STEPS.length}
          onNext={() => setPhase(phase + 1 < TOUR_STEPS.length ? phase + 1 : 'done')}
          onSkip={finish}
        />
      ) : (
        <TourComplete onStart={finish} />
      )}
    </div>
  )
}

export default TourPage
