import { Component, type ErrorInfo, type ReactNode } from 'react'
import iconConstruction from '@/assets/icons/legal/construction.svg'
import { ROUTES } from '@/constants/routes'

type ErrorBoundaryProps = {
  // 바뀌면 오류 화면을 닫고 다시 그림(화면 이동 등)
  resetKey?: string
  children: ReactNode
}

type ErrorBoundaryState = {
  error: Error | null
  resetKey?: string
}

// 화면을 그리다 오류가 나면 흰 화면 대신 다시 불러오기 · 홈으로
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error }
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey === state.resetKey) return null
    return { error: null, resetKey: props.resetKey }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main
        role="alert"
        className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col items-center justify-center bg-white px-16.5"
      >
        <div className="flex w-full flex-col items-center gap-8">
          <div className="flex flex-col items-center gap-6 text-center">
            <img src={iconConstruction} alt="" width={40} height={40} />
            <div className="flex flex-col gap-2">
              <h1 className="text-title-2 text-grey-900">화면을 불러오지 못했어요</h1>
              <p className="text-body-3 text-grey-600">
                잠시 문제가 생겼어요. 다시 불러오거나 홈으로 이동해 주세요.
              </p>
            </div>
          </div>
          <div className="flex w-full flex-col gap-2">
            <button
              type="button"
              className="bg-grey-900 h-11 w-full rounded-xl text-base leading-normal font-bold text-white"
              onClick={() => window.location.reload()}
            >
              다시 불러오기
            </button>
            <button
              type="button"
              className="border-grey-200 text-grey-700 h-11 w-full rounded-xl border bg-white text-base leading-normal font-bold"
              onClick={() => window.location.assign(ROUTES.TODAY)}
            >
              홈으로 이동
            </button>
          </div>
        </div>
      </main>
    )
  }
}

export default ErrorBoundary
