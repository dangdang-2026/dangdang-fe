import { useEffect, useState } from 'react'
import { hasProductReviewConsent, saveProductReviewConsent } from '@/api/consent'
import Switch from '@/components/common/Switch'

// 상품 혈당 후기 보태기 동의 토글. 계정 공통 설정이라 상품을 고른 모든 식사에 적용
function ProductReviewToggle({ title = '내 식후 혈당을 상품 후기에 보태기' }: { title?: string }) {
  const [checked, setChecked] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  // 지금 값을 못 받았으면 꺼짐으로 보이지 않게 따로 안내하고 다시 받기
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadTry, setLoadTry] = useState(0)

  useEffect(() => {
    let stale = false
    hasProductReviewConsent()
      .then((granted) => {
        if (!stale) setChecked(granted)
      })
      .catch(() => {
        if (!stale) setLoadFailed(true)
      })
    return () => {
      stale = true
    }
  }, [loadTry])

  // 바로 바꾸고 못 남기면 되돌림
  const change = (next: boolean) => {
    if (saving) return
    setChecked(next)
    setSaving(true)
    setFailed(false)
    saveProductReviewConsent(next)
      .catch(() => {
        setChecked(!next)
        setFailed(true)
      })
      .finally(() => setSaving(false))
  }

  return (
    <div className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-body-2 text-grey-900 font-bold">{title}</p>
        <p className={`text-xs ${failed || loadFailed ? 'text-red-500' : 'text-grey-600'}`}>
          {loadFailed
            ? '설정을 불러오지 못했어요'
            : failed
              ? '바꾸지 못했어요. 잠시 후 다시 해 주세요'
              : '상품을 고른 모든 식사에 적용 · 이름 없이 숫자만 · 언제든 끌 수 있어요'}
        </p>
      </div>
      {checked !== null ? (
        <Switch checked={checked} label="제품 후기에 보태기" onChange={change} />
      ) : (
        loadFailed && (
          <button
            type="button"
            className="text-t7 border-grey-200 text-grey-700 shrink-0 rounded-full border px-3 py-1.5 font-medium"
            onClick={() => {
              setLoadFailed(false)
              setLoadTry((count) => count + 1)
            }}
          >
            다시 불러오기
          </button>
        )
      )}
    </div>
  )
}

export default ProductReviewToggle
