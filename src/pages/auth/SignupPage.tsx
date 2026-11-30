import { useCallback, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { checkEmail, completeSignUp, sendVerifyCode, startKakaoLogin } from '@/api/auth'
import iconAlert from '@/assets/icons/auth/alert.svg'
import iconInfoBlue from '@/assets/icons/auth/caps-lock.svg'
import iconCheck from '@/assets/icons/auth/check.svg'
import iconClear from '@/assets/icons/auth/clear.svg'
import iconLoading from '@/assets/icons/auth/loading.svg'
import iconToastAlert from '@/assets/icons/auth/toast-alert.svg'
import iconToastOffline from '@/assets/icons/auth/toast-offline.svg'
import AuthField, { type FieldHelper } from '@/components/auth/AuthField'
import AuthHeader from '@/components/auth/AuthHeader'
import AuthToast from '@/components/auth/AuthToast'
import EmailVerifyStep, { type FirstSend } from '@/components/auth/EmailVerifyStep'
import NewPasswordFields from '@/components/auth/NewPasswordFields'
import { ROUTES } from '@/constants/routes'
import { useFinishLogin } from '@/hooks/useFinishLogin'
import { useGoBack } from '@/hooks/useGoBack'
import { useProfileStore } from '@/stores/useProfileStore'
import { EMAIL_PATTERN, isNewPasswordValid, replaceDomain, suggestDomain } from '@/utils/auth'

// 백엔드 displayName 최대 10자
const NAME_MAX = 10
// 가입 → 약관 → 병원 기준
const STEP_COUNT = 3

type EmailStatus =
  { kind: 'empty' | 'format' | 'available' | 'taken' | 'kakao' } | { kind: 'typo'; domain: string }

type ToastKind = 'offline' | 'limit' | 'failed' | 'wait'

const TOAST: Record<ToastKind, { icon: string; message: string }> = {
  offline: {
    icon: iconToastOffline,
    message: '인터넷 연결이 불안정해요. 입력한 내용은 그대로 있어요',
  },
  limit: {
    icon: iconToastAlert,
    message: '오늘은 인증번호를 더 받을 수 없어요. 내일 다시 시도해 주세요',
  },
  failed: {
    icon: iconToastAlert,
    message: '인증번호를 보내지 못했어요. 잠시 후 다시 시도해 주세요',
  },
  wait: {
    icon: iconToastAlert,
    message: '인증번호는 1분에 한 번 받을 수 있어요. 잠시 후 다시 시도해 주세요',
  },
}

const INPUT_CLASS =
  'text-grey-900 placeholder:text-grey-500 caret-primary peer min-w-0 flex-1 bg-transparent outline-none'

// Figma J-01~J-12 이메일 회원가입. 다음을 누르면 같은 화면에서 이메일 인증(V)으로
function SignupPage() {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.ONBOARDING)
  const finish = useFinishLogin()
  const updateProfile = useProfileStore((state) => state.updateProfile)

  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  // 어느 이메일을 확인한 결과인지 함께 둠. 그 사이 고치면 결과는 버려짐
  const [emailCheck, setEmailCheck] = useState<{ email: string; status: EmailStatus } | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<ToastKind | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  // 처음 보낸 결과. 있으면 인증 단계
  const [firstSend, setFirstSend] = useState<FirstSend | null>(null)

  const emailStatus = emailCheck?.email === email ? emailCheck.status : null
  const nameEmpty = submitted && !name.trim()

  // 칸을 떠날 때 형식 → 오타 → 중복 순으로 확인
  const inspectEmail = async (value: string) => {
    const trimmed = value.trim()
    const mark = (status: EmailStatus) => setEmailCheck({ email: trimmed, status })
    setEmail(trimmed)
    if (!trimmed || !navigator.onLine) return
    if (!EMAIL_PATTERN.test(trimmed)) return mark({ kind: 'format' })
    const domain = suggestDomain(trimmed)
    if (domain) return mark({ kind: 'typo', domain })

    try {
      const owner = await checkEmail(trimmed)
      mark({ kind: owner === 'none' ? 'available' : owner === 'email' ? 'taken' : 'kakao' })
    } catch {
      // 중복 확인 실패는 넘어감. 가입할 때 서버가 다시 막음
    }
  }

  const loginKakao = () => {
    if (!navigator.onLine) {
      setToast('offline')
      return
    }
    startKakaoLogin()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) return

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    setName(trimmedName)
    setEmail(trimmedEmail)
    setSubmitted(true)

    const emailInvalid = !trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)
    if (emailInvalid) {
      setEmailCheck({ email: trimmedEmail, status: { kind: trimmedEmail ? 'format' : 'empty' } })
    }

    const blocked =
      !trimmedName ||
      emailInvalid ||
      emailStatus?.kind === 'taken' ||
      emailStatus?.kind === 'kakao' ||
      !isNewPasswordValid(password, confirm)
    if (blocked) return

    if (!navigator.onLine) {
      setToast('offline')
      return
    }

    setLoading(true)
    try {
      const result = await sendVerifyCode(trimmedEmail)
      if (result.status === 'ok') setFirstSend({ ...result, status: 'sent' })
      // 60초 안에 다시 누름. 앞 번호를 쓸 수 있는지(메일 실패 · 5번 틀림) 몰라 기다렸다 새로 받게
      else if (result.status === 'wait') setToast('wait')
      // 메일 서버 오류면 인증 화면에서 다시 받게
      else if (result.status === 'mailFailed') setFirstSend(result)
      else if (result.status === 'limit') setToast('limit')
      else setEmailCheck({ email: trimmedEmail, status: { kind: 'taken' } })
    } catch {
      // 네트워크 오류
      setToast('failed')
    } finally {
      setLoading(false)
    }
  }

  if (firstSend !== null) {
    const backToForm = () => setFirstSend(null)
    return (
      <EmailVerifyStep
        key={firstSend.resendAt}
        email={email}
        firstSend={firstSend}
        onBack={backToForm}
        onChangeEmail={() => {
          backToForm()
          window.setTimeout(() => emailRef.current?.focus())
        }}
        onVerified={async () => {
          const result = await completeSignUp(name, email, password)
          if (result.status === 'notVerified') return 'expired'
          if (result.status === 'taken') {
            backToForm()
            setEmailCheck({ email, status: { kind: 'taken' } })
            return
          }
          // 계정은 생겼으니 다시 가입하지 않게 로그인 화면으로
          if (result.status === 'loginFailed') {
            navigate(ROUTES.LOGIN, { replace: true, state: { signedUp: true, email } })
            return
          }
          updateProfile({ name })
          // 계정은 생겼으니 마무리를 못 하면 다시 가입하지 않게 로그인 화면으로
          await finish('email', email).catch(() =>
            navigate(ROUTES.LOGIN, { replace: true, state: { signedUp: true, email } }),
          )
        }}
      />
    )
  }

  const emailHelper: FieldHelper | null =
    emailStatus?.kind === 'empty'
      ? { icon: iconAlert, text: '이메일을 입력해 주세요', tone: 'error' }
      : emailStatus?.kind === 'format'
        ? {
            icon: iconAlert,
            text: '이메일 형식을 확인해 주세요 (예: name@email.com)',
            tone: 'error',
          }
        : emailStatus?.kind === 'typo'
          ? {
              icon: iconInfoBlue,
              text: `혹시 ${emailStatus.domain}인가요?`,
              tone: 'info',
              action: {
                label: '바꾸기',
                onClick: () => void inspectEmail(replaceDomain(email, emailStatus.domain)),
              },
            }
          : emailStatus?.kind === 'available'
            ? { icon: iconCheck, text: '사용할 수 있는 이메일이에요', tone: 'success' }
            : emailStatus?.kind === 'taken'
              ? {
                  icon: iconAlert,
                  text: '이미 가입된 이메일이에요.',
                  tone: 'error',
                  action: { label: '로그인하기', onClick: () => navigate(ROUTES.LOGIN) },
                }
              : emailStatus?.kind === 'kakao'
                ? {
                    icon: iconAlert,
                    text: '카카오로 가입된 이메일이에요.',
                    tone: 'error',
                    action: { label: '카카오 로그인', onClick: loginKakao },
                  }
                : null
  const emailInvalid = ['empty', 'format', 'taken', 'kakao'].includes(emailStatus?.kind ?? '')

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white px-5 pt-3.5 pb-[max(--spacing(9),env(safe-area-inset-bottom))]">
      <AuthHeader onBack={goBack}>
        <p aria-label={`${STEP_COUNT}단계 중 1단계`} className="flex gap-1.5">
          {Array.from({ length: STEP_COUNT }, (_, index) => (
            <span
              key={index}
              className={`h-1.5 rounded-full ${index === 0 ? 'bg-primary w-7' : 'bg-grey-200 w-2.5'}`}
            />
          ))}
        </p>
      </AuthHeader>

      <div className="mt-5.5 flex flex-col gap-1.5">
        <h1 className="text-title-2 text-grey-900">계정을 만들어 주세요</h1>
        <p className="text-grey-500 text-sm leading-normal">
          건강 정보는 다음 단계에서 따로 동의를 받아요
        </p>
      </div>

      <form noValidate className="mt-8 flex flex-1 flex-col" onSubmit={submit}>
        <div className="mb-6 flex flex-col gap-4">
          <AuthField
            label="부를 이름"
            inputId="signup-name"
            invalid={nameEmpty}
            helper={
              nameEmpty
                ? { icon: iconAlert, text: '부를 이름을 입력해 주세요', tone: 'error' }
                : null
            }
            footer={
              !nameEmpty && (
                <p id="signup-name-note" className="text-body-3 text-grey-500">
                  실명이 아니어도 돼요
                </p>
              )
            }
          >
            <input
              ref={nameRef}
              id="signup-name"
              autoComplete="nickname"
              placeholder="예: 지수"
              maxLength={NAME_MAX}
              value={name}
              aria-invalid={nameEmpty}
              aria-describedby={nameEmpty ? 'signup-name-helper' : 'signup-name-note'}
              className={`text-input ${INPUT_CLASS}`}
              onChange={(event) => setName(event.target.value)}
            />
            {name && (
              <button
                type="button"
                aria-label="부를 이름 지우기"
                className="hidden shrink-0 peer-focus:block"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setName('')
                  nameRef.current?.focus()
                }}
              >
                <img src={iconClear} alt="" width={20} height={20} />
              </button>
            )}
          </AuthField>

          <AuthField
            label="이메일"
            inputId="signup-email"
            invalid={emailInvalid}
            helper={emailHelper}
          >
            <input
              ref={emailRef}
              id="signup-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@email.com"
              value={email}
              aria-invalid={emailInvalid}
              aria-describedby={emailHelper ? 'signup-email-helper' : undefined}
              className={`text-input ${INPUT_CLASS}`}
              onChange={(event) => {
                setEmail(event.target.value)
              }}
              onBlur={(event) => void inspectEmail(event.target.value)}
            />
            {email && (
              <button
                type="button"
                aria-label="이메일 지우기"
                className="hidden shrink-0 peer-focus:block"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setEmail('')
                  emailRef.current?.focus()
                }}
              >
                <img src={iconClear} alt="" width={20} height={20} />
              </button>
            )}
          </AuthField>

          <NewPasswordFields
            idPrefix="signup"
            password={password}
            confirm={confirm}
            onPasswordChange={setPassword}
            onConfirmChange={setConfirm}
            submitted={submitted}
          />
        </div>

        <button
          type="submit"
          aria-busy={loading}
          className="text-subtitle-1 bg-primary relative mt-auto h-14 shrink-0 rounded-xl leading-none text-white"
        >
          <span className={loading ? 'opacity-0' : undefined}>다음</span>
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

      {toast && (
        <AuthToast icon={TOAST[toast].icon} message={TOAST[toast].message} onClose={closeToast} />
      )}
    </main>
  )
}

export default SignupPage
