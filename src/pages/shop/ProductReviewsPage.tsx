import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import SubPageHeader from '@/components/common/SubPageHeader'
import MorePostsButton from '@/components/community/MorePostsButton'
import ProductImage from '@/components/shop/ProductImage'
import ReviewBar from '@/components/shop/ReviewBar'
import {
  getProduct,
  getProductReviews,
  type ProductReviewFilter,
  type ProductReviewPage,
} from '@/api/shop'
import { getErrorCode } from '@/api/axios'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { productPath } from '@/utils/shop'

const FILTERS: { value: ProductReviewFilter; label: string }[] = [
  { value: 'ALL', label: '전체' },
  { value: 'ONE_HOUR', label: '식후 1시간' },
  { value: 'TWO_HOUR', label: '식후 2시간' },
  { value: 'NO_INSULIN', label: '인슐린 안 씀' },
]

type Items = ProductReviewPage['items']

// 머리 상품 줄에 쓰는 값
type ProductHead = { name: string; brand: string; imageUrl: string | null }

type ListState = {
  key: string
  summary: ProductReviewPage['summary'] | null
  items: Items
  nextCursor: string | null
  status: 'loading' | 'done' | 'error'
  loadingMore: boolean
  moreFailed: boolean
}

// 예: 임신 27주 · 식후 1시간. 주수 · 시점을 모르면 뺌
function formatReviewLine(item: Items[number]) {
  const when = !item.postMealMinutes
    ? null
    : item.postMealMinutes % 60 === 0
      ? `식후 ${item.postMealMinutes / 60}시간`
      : `식후 ${item.postMealMinutes}분`
  const line = [item.pregnancyWeek !== null && `임신 ${item.pregnancyWeek}주`, when]
    .filter(Boolean)
    .join(' · ')
  return line || '식후 혈당'
}

// Figma 제품 혈당 후기: 상품 · 요약 · 필터 · 최근 기록. 이름 없이 숫자만, 의료 판단 아님
function ProductReviewsPage() {
  const { id = '' } = useParams()
  const goBack = useGoBack(ROUTES.SHOP)
  const [filter, setFilter] = useState<ProductReviewFilter>('ALL')
  // 상세에서 넘겨준 상품. 바로 열었으면 받아 옴(이때는 최근 본 상품에 남음)
  const passed = (useLocation().state as { product?: ProductHead } | null)?.product ?? null
  const [product, setProduct] = useState<
    { id: string; head: ProductHead } | { id: string; gone: true } | null
  >(null)
  const [list, setList] = useState<ListState | null>(null)
  const [reloadCount, setReloadCount] = useState(0)
  const key = `${id}|${filter}|${reloadCount}`
  // 첫 장을 받을 때마다 올림. 그 전에 보낸 더 보기 응답은 버림(필터를 바꿨다 돌아와도 섞이지 않게)
  const generation = useRef(0)

  useEffect(() => {
    if (passed) return
    let stale = false
    getProduct(id)
      .then((detail) => {
        if (stale) return
        setProduct({
          id,
          head: { name: detail.name, brand: detail.brand, imageUrl: detail.imageUrls[0] ?? null },
        })
      })
      .catch((error: unknown) => {
        if (!stale && getErrorCode(error) === 'SHOP_40401') setProduct({ id, gone: true })
      })
    return () => {
      stale = true
    }
  }, [id, passed])

  useEffect(() => {
    let stale = false
    generation.current += 1
    getProductReviews(id, filter)
      .then((page) => {
        if (stale) return
        setList({
          key,
          summary: page.summary,
          items: page.items,
          nextCursor: page.hasNext ? page.nextCursor : null,
          status: 'done',
          loadingMore: false,
          moreFailed: false,
        })
      })
      .catch(() => {
        if (stale) return
        setList({
          key,
          summary: null,
          items: [],
          nextCursor: null,
          status: 'error',
          loadingMore: false,
          moreFailed: false,
        })
      })
    return () => {
      stale = true
    }
  }, [id, filter, key])

  const current = list?.key === key ? list : null
  const loaded = product?.id === id ? product : null
  const detail = passed ?? (loaded && 'head' in loaded ? loaded.head : null)
  const gone = !!loaded && 'gone' in loaded
  const summary = current?.summary ?? null
  const counted =
    summary &&
    !summary.collecting &&
    summary.reviewerCount !== null &&
    summary.inTargetCount !== null
      ? {
          total: summary.reviewerCount,
          inTarget: summary.inTargetCount,
          above: summary.aboveCount ?? summary.reviewerCount - summary.inTargetCount,
        }
      : null

  const loadMore = () => {
    if (!current?.nextCursor || current.loadingMore) return
    const cursor = current.nextCursor
    const sent = generation.current
    setList({ ...current, loadingMore: true, moreFailed: false })
    getProductReviews(id, filter, cursor)
      .then((page) =>
        setList((prev) =>
          prev?.key === key && sent === generation.current
            ? {
                ...prev,
                items: [
                  ...prev.items,
                  ...page.items.filter((item) => !prev.items.some((seen) => seen.id === item.id)),
                ],
                nextCursor: page.hasNext ? page.nextCursor : null,
                loadingMore: false,
              }
            : prev,
        ),
      )
      .catch(() =>
        setList((prev) =>
          prev?.key === key && sent === generation.current
            ? { ...prev, loadingMore: false, moreFailed: true }
            : prev,
        ),
      )
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white px-5 pt-2 pb-10">
      <SubPageHeader title="혈당 후기" onBack={goBack} />

      {detail && (
        <div className="mt-2 flex items-center gap-3">
          <ProductImage src={detail.imageUrl} className="size-12 rounded-xl bg-yellow-50" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-body-2 text-grey-900 truncate font-bold">{detail.name}</span>
            <span className="text-grey-600 text-xs">{detail.brand}</span>
          </div>
          <Link to={productPath(id)} className="text-t7 text-grey-700 shrink-0 font-medium">
            상품 보기 ›
          </Link>
        </div>
      )}

      {gone && <p className="text-t7 text-grey-600 mt-2">판매가 끝났거나 없는 상품이에요</p>}

      <section className="mt-5 flex flex-col gap-3 rounded-3xl bg-yellow-50 px-5 py-6">
        {counted ? (
          <>
            <h2 className="text-t3 text-grey-900">
              {counted.total}명 중 <span className="text-primary">{counted.inTarget}명</span>이
              <br />
              <span className="text-primary">식후 목표 안</span>이었어요
            </h2>
            <ReviewBar inTarget={counted.inTarget} total={counted.total} />
            <p className="flex gap-4 text-xs leading-snug font-medium">
              <span className="text-primary flex items-center gap-1">
                <span aria-hidden className="bg-primary size-2 rounded-full" />
                목표 안 {counted.inTarget}명
              </span>
              <span className="text-grey-500 flex items-center gap-1">
                <span aria-hidden className="bg-grey-400 size-2 rounded-full" />
                목표보다 높음 {counted.above}명
              </span>
            </p>
          </>
        ) : (
          <>
            <h2 className="text-t4 text-grey-900">
              {current?.status === 'error'
                ? '혈당 후기를 불러오지 못했어요'
                : current
                  ? '아직 혈당 후기를 모으는 중이에요'
                  : '혈당 후기를 불러오는 중이에요'}
            </h2>
            {current?.status === 'done' && (
              <p className="text-t7 text-grey-700">5명 이상 모이면 숫자를 보여 드려요</p>
            )}
            {current?.status === 'error' && (
              <button
                type="button"
                className="text-t7 text-grey-700 border-grey-200 self-start rounded-full border bg-white px-4 py-2 font-medium"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                다시 불러오기
              </button>
            )}
          </>
        )}
      </section>

      <div className="mt-5 flex [scrollbar-width:none] gap-1.5 overflow-x-auto">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            className={`shrink-0 rounded-full px-3.5 py-2 text-sm leading-snug ${
              filter === option.value
                ? 'text-grey-900 bg-yellow-50 font-bold'
                : 'text-grey-700 font-medium'
            }`}
            onClick={() => setFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {current && current.items.length > 0 && (
        <section className="mt-5">
          <h3 className="text-body-2 text-grey-900 font-bold">최근 기록</h3>
          <ul className="mt-1">
            {current.items.map((item) => (
              <li key={item.id} className="border-grey-100 flex items-center gap-3 border-b py-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-body-2 text-grey-900">{formatReviewLine(item)}</span>
                  <span className="text-grey-600 truncate text-xs">
                    함께 먹은 것: {item.withFoods.length > 0 ? item.withFoods.join(', ') : '없음'}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-1 text-xs font-bold ${
                    item.inTarget ? 'text-primary bg-yellow-50' : 'bg-grey-50 text-grey-600'
                  }`}
                >
                  {item.inTarget ? '목표 안' : '목표보다 높음'}
                </span>
              </li>
            ))}
          </ul>
          {current.nextCursor && (
            <MorePostsButton
              loading={current.loadingMore}
              failed={current.moreFailed}
              label="기록 더 보기"
              onClick={loadMore}
            />
          )}
        </section>
      )}

      <p className="bg-grey-50 text-t7 text-grey-600 mt-6 rounded-2xl px-4 py-3.5 leading-relaxed">
        산모들이 남긴 기록을 이름 없이 모은 숫자예요. 의료 판단이 아니고, 같은 제품도 사람마다
        달라요. 기록이 5명보다 적으면 숫자를 보여 주지 않아요.
      </p>
    </main>
  )
}

export default ProductReviewsPage
