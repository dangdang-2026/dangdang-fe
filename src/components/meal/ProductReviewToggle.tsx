import { useEffect, useState } from 'react'
import { hasProductReviewConsent, saveProductReviewConsent } from '@/api/consent'
import Switch from '@/components/common/Switch'

// Figma 제품으로 적기 「내 식후 혈당을 이 제품 후기에 보태기」(상품 혈당 후기 동의). 처음엔 꺼짐
// title: 마이에선 「상품 혈당 후기에 보태기」처럼 바꿔 씀
function ProductReviewToggle({
  title = '내 식후 혈당을 이 제품 후기에 보태기',
}: {
  title?: string
}) {
  const [checked, setChecked] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stale = false
    hasProductReviewConsent()
      .then((granted) => {
        if (!stale) setChecked(granted)
      })
      .catch(() => {
        if (!stale) setChecked(false)
      })
    return () => {
      stale = true
    }
  }, [])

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
        <p className={`text-xs ${failed ? 'text-red-500' : 'text-grey-600'}`}>
          {failed
            ? '바꾸지 못했어요. 잠시 후 다시 해 주세요'
            : '이름 없이 숫자만 모여요 · 언제든 끌 수 있어요'}
        </p>
      </div>
      {checked !== null && (
        <Switch checked={checked} label="제품 후기에 보태기" onChange={change} />
      )}
    </div>
  )
}

export default ProductReviewToggle
