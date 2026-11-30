import { useEffect, useState } from 'react'
import iconClear from '@/assets/icons/clear.svg'
import iconSearch from '@/assets/icons/search.svg'
import ProductImage from '@/components/shop/ProductImage'
import { getProducts, getRecommendedProducts, type Product } from '@/api/shop'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { formatPrice, formatReviewShort, productFoodName } from '@/utils/shop'

const SEARCH_LIMIT = 8
// 검색 전에 보여 줄 추천 수(Figma 간식 추천 두 개)
const RECOMMEND_LIMIT = 2

type ProductPickerProps = {
  // 고른 상품 이름(「브랜드 상품명」)
  selectedNames: string[]
  onPick: (product: Product) => void
  onClose: () => void
}

// 후기 수 글자. 예: 후기 23 · 후기 없음
function reviewCount(product: Product) {
  const review = product.review
  if (!review) return null
  if (review.collecting || review.reviewerCount === null) return '후기 모으는 중'
  return `후기 ${review.reviewerCount}`
}

// Figma 식사 내용 · 제품으로 적기: 상점 상품 찾기. 검색 전엔 「이런 간식은 어때요?」 추천
function ProductPicker({ selectedNames, onPick, onClose }: ProductPickerProps) {
  const [query, setQuery] = useState('')
  const keyword = useDebouncedValue(query.trim(), 300)
  const [results, setResults] = useState<{
    keyword: string
    items: Product[]
    status: 'done' | 'error'
  } | null>(null)
  const [recommended, setRecommended] = useState<Product[]>([])
  const [recommendHidden, setRecommendHidden] = useState(false)

  useEffect(() => {
    let stale = false
    getRecommendedProducts(RECOMMEND_LIMIT)
      .then(({ items }) => {
        if (!stale) setRecommended(items.map((item) => item.product))
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [])

  useEffect(() => {
    if (!keyword) return
    let stale = false
    getProducts({ q: keyword }, 0, SEARCH_LIMIT)
      .then(({ items }) => {
        if (!stale) setResults({ keyword, items, status: 'done' })
      })
      .catch(() => {
        if (!stale) setResults({ keyword, items: [], status: 'error' })
      })
    return () => {
      stale = true
    }
  }, [keyword])

  const current = keyword && results?.keyword === keyword ? results : null

  return (
    <>
      <div className="border-primary rounded-key flex items-center gap-2 border-2 px-3.5 py-3">
        <img src={iconSearch} alt="" width={18} height={18} />
        <input
          autoFocus
          type="search"
          aria-label="제품 이름 검색"
          placeholder="제품 이름을 적어 주세요"
          value={query}
          maxLength={100}
          className="text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 bg-transparent text-base font-medium outline-none [&::-webkit-search-cancel-button]:hidden"
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          aria-label={query ? '검색어 지우기' : '검색 닫기'}
          onClick={() => (query ? setQuery('') : onClose())}
        >
          <img src={iconClear} alt="" width={18} height={18} />
        </button>
      </div>

      {keyword ? (
        current === null ? (
          <p className="text-grey-500 py-5 text-center text-sm">찾는 중이에요</p>
        ) : current.items.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {current.items.map((product) => {
              const name = productFoodName(product)
              const picked = selectedNames.includes(name)
              const count = reviewCount(product)
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    aria-pressed={picked}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left ${
                      picked ? 'bg-yellow-50' : ''
                    }`}
                    onClick={() => onPick(product)}
                  >
                    <span
                      aria-hidden
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        picked ? 'border-primary' : 'border-grey-300'
                      }`}
                    >
                      {picked && <span className="bg-primary size-2.5 rounded-full" />}
                    </span>
                    <ProductImage
                      src={product.imageUrl}
                      className="size-11 shrink-0 rounded-xl bg-yellow-50"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body-2 text-grey-900 truncate font-bold">
                        {product.name}
                      </span>
                      <span className="text-grey-600 text-xs">{product.brand}</span>
                    </span>
                    {count && (
                      <span
                        className={`shrink-0 text-xs font-medium ${
                          product.review && !product.review.collecting
                            ? 'text-primary'
                            : 'text-grey-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-grey-600 py-5 text-center text-sm">
            {current.status === 'error'
              ? '찾지 못했어요. 잠시 후 다시 해 주세요.'
              : '상점에 없는 제품이에요. 음식 이름으로 적어 주세요.'}
          </p>
        )
      ) : (
        !recommendHidden &&
        recommended.length > 0 && (
          <section className="bg-grey-50 flex flex-col gap-2.5 rounded-2xl p-3.5">
            <div className="flex items-center gap-1.5">
              <h3 className="text-body-2 text-grey-900 flex-1 font-bold">
                이런 간식은 어때요? <span className="text-grey-500 text-xs font-medium">제휴</span>
              </h3>
              <button type="button" aria-label="추천 닫기" onClick={() => setRecommendHidden(true)}>
                <img src={iconClear} alt="" width={16} height={16} />
              </button>
            </div>
            {recommended.map((product) => {
              const review = product.review
              return (
                // 상점으로 가면 적던 식사가 사라져서, 누르면 이 식사에 바로 고름
                <button
                  key={product.id}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left"
                  onClick={() => onPick(product)}
                >
                  <ProductImage
                    src={product.imageUrl}
                    className="size-14 shrink-0 rounded-xl bg-yellow-50"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body-2 text-grey-900 truncate font-bold">
                      {product.name}
                    </span>
                    <span className="text-grey-600 text-xs">
                      {[product.brand, product.price !== null && formatPrice(product.price)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {formatReviewShort(review) && review && (
                      <span className="text-primary text-xs">
                        산모 {review.inTargetCount}/{review.reviewerCount}명 식후 목표 안
                      </span>
                    )}
                  </span>
                  <span className="text-t7 text-grey-700 shrink-0">고르기</span>
                </button>
              )
            })}
          </section>
        )
      )}
    </>
  )
}

export default ProductPicker
