import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { resetPassword, verifyResetToken } from '@/api/auth'
import iconLoading from '@/assets/icons/auth/loading.svg'
import iconResultDone from '@/assets/icons/auth/result-done.svg'
import iconResultExpired from '@/assets/icons/auth/result-expired.svg'
import iconToastAlert from '@/assets/icons/auth/toast-alert.svg'
import iconToastOffline from '@/assets/icons/auth/toast-offline.svg'
import AuthHeader from '@/components/auth/AuthHeader'
import AuthResultScreen from '@/components/auth/AuthResultScreen'
import AuthToast from '@/components/auth/AuthToast'
import NewPasswordFields from '@/components/auth/NewPasswordFields'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { isNewPasswordValid } from '@/utils/auth'

type ResetStep = 'verifying' | 'form' | 'expired' | 'done'
type ToastKind = 'offline' | 'failed'

const TOAST: Record<ToastKind, { icon: string; message: string }> = {
  offline: {
    icon: iconToastOffline,
    message: '인터넷 연결이 불안정해요. 입력한 내용은 그대로 있어요',
  },
  failed: {
    icon: iconToastAlert,
    message: '비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요',
  },
}

// Figma R-05~R-10 메일 링크로 들어와 새 비밀번호 정하기
function PasswordResetPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.LOGIN)
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''

  // 열 때 토큰이 아직 쓸 수 있는지 먼저 확인. 토큰이 아예 없으면 바로 만료
  const [step, setStep] = useState<ResetStep>(token ? 'verifying' : 'expired')
  // 가린 이메일(ji***@x.com). 확인되면 계정 줄에 보여 줌
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [sameAsBefore, setSameAsBefore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<ToastKind | null>(null)
  const closeToast = useCallback(() => setToast(null), [])

  // 링크 확인: 쓸 수 있으면 계정 줄과 함께 폼, 만료·사용됨이면 바로 만료 화면
  useEffect(() => {
    if (!token) return
    let canceled = false
    void verifyResetToken(token).then((result) => {
      if (canceled) return
      if (result.status === 'ok') {
        setEmail(result.email)
        setStep('form')
      } else if (result.status === 'expired') {
        setStep('expired')
      } else {
        // 끊김이면 폼으로 넘어가 제출할 때 다시 확인
        setStep('form')
      }
    })
    return () => {
      canceled = true
    }
  }, [token])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) return
    setSubmitted(true)
    if (!isNewPasswordValid(password, confirm)) return
    if (!navigator.onLine) {
      setToast('offline')
      return
    }

    setLoading(true)
    let result
    try {
      result = await resetPassword(token, password)
    } catch {
      setToast('failed')
      return
    } finally {
      setLoading(false)
    }

    if (result.status === 'same') setSameAsBefore(true)
    else setStep(result.status === 'ok' ? 'done' : 'expired')
  }

  if (step === 'verifying') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-3.5">
        <AuthHeader onBack={goBack}>
          <p className="text-subtitle-1 text-grey-900">비밀번호 재설정</p>
        </AuthHeader>
        <div
          className="flex flex-1 items-center justify-center"
          role="status"
          aria-label="링크 확인 중"
        >
          <img src={iconLoading} alt="" width={31} height={7} />
        </div>
      </main>
    )
  }

  if (step === 'expired') {
    return (
      <AuthResultScreen
        headerTitle="비밀번호 재설정"
        title="링크가 만료됐어요"
        description={
          <>
            이 링크는 더 이상 쓸 수 없어요.
            <br />
            링크는 30분 동안 한 번만 쓸 수 있어요.
          </>
        }
        icon={iconResultExpired}
        iconClassName="bg-grey-100"
        onBack={goBack}
        action={{
          label: '링크 다시 받기',
          onClick: () => navigate(ROUTES.PASSWORD_FIND, { replace: true }),
        }}
      />
    )
  }

  if (step === 'done') {
    return (
      <AuthResultScreen
        headerTitle="비밀번호 재설정"
        title="비밀번호를 바꿨어요"
        description={
          <>
            당당 앱으로 돌아가서
            <br />새 비밀번호로 로그인해 주세요.
          </>
        }
        icon={iconResultDone}
        iconClassName="bg-green-50"
        onBack={goBack}
        action={{
          label: '이 브라우저에서 로그인하기',
          onClick: () => navigate(ROUTES.LOGIN, { replace: true }),
        }}
      />
    )
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-3.5 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      <AuthHeader onBack={goBack}>
        <p className="text-subtitle-1 text-grey-900">비밀번호 재설정</p>
      </AuthHeader>

      <div className="mt-7 flex flex-col gap-1.5">
        <h1 className="text-title-2 text-grey-900">
          새 비밀번호를
          <br />
          정해 주세요
        </h1>
        {/* 링크 확인으로 받은 가린 이메일(끊겨서 못 받았으면 생략) */}
        {email && <p className="text-grey-500 text-sm leading-normal font-medium">{email} 계정</p>}
      </div>

      <form noValidate className="mt-8 flex flex-1 flex-col" onSubmit={submit}>
        <div className="mb-6 flex flex-col gap-4">
          <NewPasswordFields
            idPrefix="reset"
            password={password}
            confirm={confirm}
            onPasswordChange={(value) => {
              setPassword(value)
              setSameAsBefore(false)
            }}
            onConfirmChange={setConfirm}
            submitted={submitted}
            passwordError={sameAsBefore ? '이전과 같은 비밀번호는 쓸 수 없어요.' : null}
            mismatchText="비밀번호가 서로 달라요"
          />
        </div>

        <button
          type="submit"
          aria-busy={loading}
          className="text-subtitle-1 bg-primary relative mt-auto h-14 shrink-0 rounded-xl leading-none text-white"
        >
          <span className={loading ? 'opacity-0' : undefined}>비밀번호 바꾸기</span>
          {loading && (
            <img
              src={iconLoading}
              alt=""
              width={31}
              height={7}
              className="absolute top-1/2 left-1/2 -translate-1/2"
            />
          )}
        </button>
      </form>

      {toast && <AuthToast {...TOAST[toast]} onClose={closeToast} />}
    </main>
  )
}

export default PasswordResetPage
