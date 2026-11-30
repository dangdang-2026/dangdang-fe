import { Link } from 'react-router'
import iconClose from '@/assets/icons/close.svg'
import iconHeartFilled from '@/assets/icons/shop/heart-filled.svg'
import iconHeart from '@/assets/icons/shop/heart.svg'
import type { Product } from '@/api/shop'
import ProductImage from '@/components/shop/ProductImage'
import { formatPrice, formatReviewShort, productPath, productReviewsPath } from '@/utils/shop'

type ProductCardProps = {
  product: Product
  // 찜한 상품 화면처럼 사진 위 하트로 바로 찜 빼기
  onToggleLike?: () => void
  // 최근 본 상품처럼 사진 위 X로 목록에서 지우기
  onRemove?: () => void
}

// 상품 2열 카드: 사진 · 브랜드 · 이름 · 가격
function ProductCard({ product, onToggleLike, onRemove }: ProductCardProps) {
  const to = productPath(product.id)
  const reviewShort = formatReviewShort(product.review)
  return (
    <div className="flex flex-col">
      <div className="relative">
        <Link to={to} tabIndex={-1} aria-hidden>
          <ProductImage src={product.imageUrl} className="bg-grey-100 aspect-square rounded-2xl" />
        </Link>
        {/* Figma 저당 추천 카드: 사진 위 「목표 안 18/23명」 */}
        {reviewShort && (
          <span className="text-primary absolute top-2.5 left-2.5 rounded-md bg-yellow-50 px-2 py-0.5 text-xs font-bold">
            {reviewShort}
          </span>
        )}
        {onToggleLike && (
          <button
            type="button"
            aria-label={product.liked ? '찜 빼기' : '찜하기'}
            aria-pressed={product.liked}
            className="absolute right-2.5 bottom-2.5"
            onClick={onToggleLike}
          >
            <img src={product.liked ? iconHeartFilled : iconHeart} alt="" width={24} height={24} />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            aria-label={`${product.name} 지우기`}
            className="absolute top-2 right-2 rounded-full bg-white/85 p-1"
            onClick={onRemove}
          >
            <img src={iconClose} alt="" width={16} height={16} />
          </button>
        )}
      </div>
      <Link to={to} className="mt-2.5 flex flex-col gap-1">
        <span className="text-grey-700 text-xs">{product.brand}</span>
        <span className="text-body-2 text-grey-900 line-clamp-2">{product.name}</span>
        {product.price !== null && (
          <span className="text-grey-900 text-base font-bold">{formatPrice(product.price)}</span>
        )}
      </Link>
      {/* 후기 수는 후기 화면으로(상품 링크와 따로) */}
      {product.review && !product.review.collecting && product.review.reviewerCount !== null && (
        <Link
          to={productReviewsPath(product.id)}
          state={{
            product: { name: product.name, brand: product.brand, imageUrl: product.imageUrl },
          }}
          className="text-primary mt-1 self-start text-xs font-medium"
        >
          혈당 후기 {product.review.reviewerCount}
        </Link>
      )}
    </div>
  )
}

export default ProductCard
