import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import iconClear from '@/assets/icons/clear.svg'
import iconGuideArrow from '@/assets/icons/community/source-arrow.svg'
import iconGuide from '@/assets/icons/meal-guide/utensils.svg'
import iconAlert from '@/assets/icons/meal/alert.svg'
import iconPlusMd from '@/assets/icons/plus-md.svg'
import iconSearch from '@/assets/icons/search.svg'
import iconSearchSm from '@/assets/icons/search-sm.svg'
import BottomSheet from '@/components/common/BottomSheet'
import ConfirmDialog from '@/components/common/ConfirmDialog'
import AiPhotoRow from '@/components/meal/AiPhotoRow'
import FoodChip from '@/components/meal/FoodChip'
import MealGuideSheet from '@/components/meal/MealGuideSheet'
import MyFoodForm from '@/components/meal/MyFoodForm'
import NutritionCard from '@/components/meal/NutritionCard'
import NutritionSourceSheet from '@/components/meal/NutritionSourceSheet'
import ProductPicker from '@/components/meal/ProductPicker'
import { productFoodName } from '@/utils/shop'
import ProductReviewToggle from '@/components/meal/ProductReviewToggle'
import type { Product } from '@/api/shop'
import { MEAL_LABEL } from '@/constants/glucose'
import { foodHistoryPath } from '@/constants/routes'
import { useFoodSearch, useFoods } from '@/hooks/useFoods'
import { useFoodStore } from '@/stores/useFoodStore'
import { useGlucoseStore } from '@/stores/useGlucoseStore'
import { useMealSettingsStore } from '@/stores/useMealSettingsStore'
import type { Food, Meal, MyFood, NutritionEdits, Portion } from '@/types/glucose'
import { formatTime } from '@/utils/date'
import {
  findFood,
  findStaple,
  formatPortion,
  formatSaveLabel,
  getRecentFoods,
  gramsToServings,
  toNearestPortion,
  type NutritionItem,
} from '@/utils/meal'

const PORTIONS: Portion[] = ['half', 'one', 'one-half']
const RECENT_LIMIT = 3
const SEARCH_LIMIT = 8
// 그램 칸은 세 자리(999g)까지. 주식 한 끼로 그 이상은 잘못 적은 값
const GRAM_MAX_DIGITS = 3

// 사진 분석 상태. found면 후보와 미리 고를 1등 후보
export type PhotoAnalysis = {
  photoUrl: string
  status: 'finding' | 'found'
  candidates: string[]
  preselect: string[]
}

type MealContentSheetProps = {
  meal: Meal
  // 이미 적은 식사를 고칠 때
  editing?: boolean
  // 사진에서 후보를 못 찾고 넘어온 경우(F-05). 검색부터 열림
  photoFailed?: boolean
  // 찾는 중에 이름으로 넘어온 경우(F-03·F-04). 분석이 끝나면 후보 칩으로
  photoAnalysis?: PhotoAnalysis
  onClose: () => void
  // 사진 실패(F-05)에서 다시 찍기. 사진 흐름일 때만
  onRetake?: () => void
  // 고칠 때만. 이 기록 지우기
  onDelete?: () => void
  // 주식을 고르지 않으면 portion 없음. nutritionEdits는 내가 잰 영양값, stapleGrams는 그램으로 적은 주식 무게
  onSaved: (
    foods: string[],
    portion?: Portion,
    nutritionEdits?: NutritionEdits,
    stapleGrams?: number,
  ) => void
}

// Figma F-01·F-05·F-07·D-09 식사 내용 적기. 최근 음식·이름 검색으로 고르고 양 선택
function MealContentSheet({
  meal,
  editing,
  photoFailed,
  photoAnalysis,
  onClose,
  onRetake,
  onDelete,
  onSaved,
}: MealContentSheetProps) {
  const navigate = useNavigate()
  const meals = useGlucoseStore((state) => state.meals)
  const foods = useFoods()
  const [selected, setSelected] = useState<string[]>(meal.foods ?? [])
  const [portion, setPortion] = useState<Portion>(meal.portion ?? 'one')
  const [gramText, setGramText] = useState(meal.stapleGrams ? String(meal.stapleGrams) : '')
  // 고른 음식 · 그램을 바꿨으면 닫기 전에 버릴지 물어봄
  const [discardOpen, setDiscardOpen] = useState(false)
  // 버리기 확인 뒤 할 동작: 닫기 | 다시 찍기
  const [discardTo, setDiscardTo] = useState<'close' | 'retake'>('close')
  const initialFoods = meal.foods ?? []
  const dirty =
    selected.length !== initialFoods.length ||
    selected.some((name) => !initialFoods.includes(name)) ||
    gramText !== (meal.stapleGrams ? String(meal.stapleGrams) : '')
  const requestClose = () => {
    if (!dirty) return onClose()
    setDiscardTo('close')
    setDiscardOpen(true)
  }
  // 다시 찍기도 고른 음식이 있으면 먼저 버릴지 물어봄
  const requestRetake = () => {
    if (!onRetake) return
    if (!dirty) return onRetake()
    setDiscardTo('retake')
    setDiscardOpen(true)
  }
  // 설정이 그램이면 그램 칸을 먼저(M-20)
  const gramFirst = useMealSettingsStore((state) => state.portionUnit === 'GRAM')
  const [nutritionEdits, setNutritionEdits] = useState<NutritionEdits>(meal.nutritionEdits ?? {})
  const [searching, setSearching] = useState(!!photoFailed)
  // 검색: 음식 이름(식약처 · 내 음식) | 제품으로 찾기(상점 상품)
  const [searchMode, setSearchMode] = useState<'food' | 'product'>('food')
  const [query, setQuery] = useState('')
  // 검색으로 고른 음식도 칩으로 계속 보여 줌
  const [searched, setSearched] = useState<string[]>([])
  // 내 음식 추가 중인 이름
  const [addingName, setAddingName] = useState<string | null>(null)
  const addMyFood = useFoodStore((state) => state.addMyFood)

  // 분석이 끝나면 1등 후보를 고른 음식에 더함(이미 고른 건 유지)
  const [seenStatus, setSeenStatus] = useState(photoAnalysis?.status)
  if (photoAnalysis?.status !== seenStatus) {
    setSeenStatus(photoAnalysis?.status)
    if (photoAnalysis?.status === 'found') {
      setSelected((prev) => [...new Set([...prev, ...photoAnalysis.preselect])])
    }
  }
  // AI 후보 칩: 지금 찾은 후보, 아니면 사진으로 적은 끼니를 다시 열 때 저장한 후보
  const aiChips =
    photoAnalysis?.status === 'found'
      ? photoAnalysis.candidates
      : meal.aiCandidates?.length
        ? meal.aiCandidates
        : null
  const aiRowStatus = photoAnalysis ? photoAnalysis.status : aiChips ? 'saved' : null

  const recent = getRecentFoods(
    meals.filter((item) => item.id !== meal.id),
    RECENT_LIMIT,
  )
  const chips = [
    ...new Set([
      ...(aiChips ?? []),
      ...(meal.foods ?? []),
      // 내가 먹은 최근 음식만(목업 기본 음식 없음). AI 후보가 있으면 후보만
      ...(aiChips ? [] : recent),
      ...searched,
    ]),
  ]
  // 양은 주식(밥·면 등)만 받음. 반찬은 이름만 기록
  const staple = findStaple(selected, foods)
  // 1인분 무게를 아는 주식만 그램으로 적음. 서버엔 인분 수로 바꿔 보냄
  // 주식을 다른 음식으로 바꾸면 적던 그램은 비움. 처음 불러올 땐 그대로
  const [gramFor, setGramFor] = useState(staple?.name)
  if (staple?.name !== gramFor) {
    if (gramFor) setGramText('')
    setGramFor(staple?.name)
  }
  const servingGrams = staple?.nutrition?.grams
  const stapleGrams = servingGrams && Number(gramText) > 0 ? Number(gramText) : undefined
  const savedPortion = !staple
    ? undefined
    : stapleGrams && servingGrams
      ? toNearestPortion(gramsToServings(stapleGrams, servingGrams))
      : portion
  // 영양 참고값이 있는 고른 음식. 주식은 고른 양, 반찬은 1인분 기준
  const nutritionItems: NutritionItem[] = selected
    .map((name) => findFood(name, foods))
    .filter((food) => food?.nutrition !== undefined)
    .map((food) => ({
      food: food!,
      portion: food === staple ? savedPortion : undefined,
      grams: food === staple ? stapleGrams : undefined,
    }))
  // 고른 음식 중 전에 먹은 적 있는 것 하나(주식 먼저). 지난 기록 링크로
  const pastMeals = meals.filter((item) => item.id !== meal.id)
  const countEaten = (name: string) => pastMeals.filter((item) => item.foods?.includes(name)).length
  const historyFood = [...(staple ? [staple.name] : []), ...selected].find(
    (name) => countEaten(name) > 0,
  )
  const [sourceItem, setSourceItem] = useState<NutritionItem | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const closeGuide = useCallback(() => setGuideOpen(false), [])
  const closeSource = useCallback(() => setSourceItem(null), [])

  const keyword = query.trim()
  const { foods: results, status: searchStatus } = useFoodSearch(keyword, SEARCH_LIMIT)
  const rememberFood = useFoodStore((state) => state.rememberFood)

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    )
  }

  const pickSearched = (food: Food) => {
    const { name } = food
    if (food.code) rememberFood(food)
    if (!selected.includes(name)) setSelected((prev) => [...prev, name])
    setSearched((prev) => (prev.includes(name) ? prev : [...prev, name]))
    setQuery('')
    setSearching(false)
  }

  // 상점 상품을 고르면 「브랜드 상품명」 1개로. 서버엔 상품 번호로 보내 후기에 모일 수 있게
  const pickProduct = (product: Product) => {
    const name = productFoodName(product)
    rememberFood({ name, unit: '개', productId: product.id })
    if (!selected.includes(name)) setSelected((prev) => [...prev, name])
    setSearched((prev) => (prev.includes(name) ? prev : [...prev, name]))
    setSearching(false)
    setSearchMode('food')
  }
  // 고른 것 중 상점 상품이 있으면 후기 보태기 켜고 끄기를 보여 줌
  const hasProduct = selected.some((name) => findFood(name, foods)?.productId)

  // 내 음식을 추가하면 고른 음식에 더해 바로 저장
  const handleAddMyFood = (food: MyFood) => {
    addMyFood(food)
    // 이미 고른 주식이 있으면 그 양 유지
    const nextPortion = staple ? savedPortion : food.staple ? food.portion : undefined
    onSaved([...new Set([...selected, food.name])], nextPortion, nutritionEdits, stapleGrams)
  }

  const mealLabel = MEAL_LABEL[meal.type]

  // 양 칩. 그램을 적었으면 칩은 고르지 않은 상태로
  const portionChips = staple && (
    <div className="flex gap-2">
      {PORTIONS.map((item) => {
        const isSelected = !stapleGrams && item === portion
        return (
          <button
            key={item}
            type="button"
            aria-pressed={isSelected}
            className={`text-t6 rounded-key flex-1 border-2 py-3 font-bold ${
              isSelected
                ? 'border-primary text-grey-800 bg-yellow-50'
                : 'border-grey-200 text-grey-600 bg-white'
            }`}
            onClick={() => {
              setPortion(item)
              setGramText('')
            }}
          >
            {formatPortion(item, staple.unit)}
          </button>
        )
      })}
    </div>
  )
  // Figma F-01 그램 칸. 숫자만, 비우면 칩 양으로
  const gramField = staple && (
    <label className="bg-grey-50 rounded-key flex items-center gap-2 px-3.5 py-3">
      <input
        type="text"
        inputMode="numeric"
        aria-label={`${staple.name} 그램`}
        placeholder="예) 210"
        value={gramText}
        className="text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 bg-transparent text-base leading-snug font-medium outline-none"
        onChange={(event) =>
          setGramText(event.target.value.replace(/\D/g, '').slice(0, GRAM_MAX_DIGITS))
        }
      />
      <span className="text-body-2 text-grey-600 leading-snug">g</span>
    </label>
  )

  if (addingName !== null) {
    return (
      <BottomSheet label="내 음식 추가" onClose={onClose}>
        <MyFoodForm
          initialName={addingName}
          onBack={() => setAddingName(null)}
          onAdd={handleAddMyFood}
        />
      </BottomSheet>
    )
  }

  return (
    <>
      {/* 출처 시트가 떠 있으면 Esc·딤은 출처 시트만 닫음 */}
      <BottomSheet
        label="식사 내용"
        onClose={sourceItem ? closeSource : guideOpen ? closeGuide : requestClose}
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-t4 text-grey-900">
            {editing ? `${mealLabel} 기록 고치기` : `${mealLabel}에 뭐 드셨어요?`}
          </h2>
          {!searching && (
            <p className="text-t6 text-grey-700">
              {editing
                ? `${formatTime(new Date(meal.startedAt))}에 적은 ${meal.type === 'snack' ? '간식' : '식사'}예요`
                : meal.type === 'snack'
                  ? '간식은 식후 혈당을 재지 않아요'
                  : '나중에 적어도 알림은 그대로 와요'}
            </p>
          )}
        </div>

        {/* Figma F-01 → F-20 내 식사 안내 보기 */}
        {!searching && (
          <button
            type="button"
            className="border-grey-200 text-body-3 text-grey-700 flex items-center gap-1.5 rounded-xl border bg-white py-2.5 pr-3 pl-3.5 text-left"
            onClick={() => setGuideOpen(true)}
          >
            <img src={iconGuide} alt="" width={16} height={16} />
            <span className="flex-1">내 식사 안내 보기</span>
            <img src={iconGuideArrow} alt="" width={14} height={14} />
          </button>
        )}

        {aiRowStatus && !searching && (
          <AiPhotoRow photoUrl={photoAnalysis?.photoUrl} status={aiRowStatus} />
        )}

        {photoFailed && (
          <div className="bg-grey-50 rounded-bubble flex items-start gap-2.5 px-4 py-3.5">
            <img src={iconAlert} alt="" width={18} height={18} className="mt-0.5 shrink-0" />
            <div className="flex flex-col items-start gap-0.5">
              <p className="text-t6 text-grey-800 font-bold">음식 후보를 찾지 못했어요</p>
              <p className="text-t7 text-grey-700">
                이름으로 바로 적을 수 있어요. 알림은 그대로 와요.
              </p>
              {onRetake && (
                <button
                  type="button"
                  className="text-t7 text-grey-600 mt-1 font-bold"
                  onClick={requestRetake}
                >
                  다시 찍기 ›
                </button>
              )}
            </div>
          </div>
        )}

        {searching && (
          // Figma 제품으로 적기: 음식 이름 | 제품으로 찾기
          <div role="tablist" className="bg-grey-100 flex rounded-xl p-1">
            {(['food', 'product'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={searchMode === mode}
                className={`h-10 flex-1 rounded-lg text-sm leading-snug ${
                  searchMode === mode
                    ? 'shadow-segment text-grey-900 bg-white font-bold'
                    : 'text-grey-600 font-medium'
                }`}
                onClick={() => setSearchMode(mode)}
              >
                {mode === 'food' ? '음식 이름' : '제품으로 찾기'}
              </button>
            ))}
          </div>
        )}

        {searching && searchMode === 'product' ? (
          <>
            <ProductPicker
              selectedNames={selected}
              onPick={pickProduct}
              onClose={() => {
                setSearching(false)
                setSearchMode('food')
              }}
            />
            <ProductReviewToggle />
          </>
        ) : searching ? (
          <>
            <div className="border-primary rounded-key flex items-center gap-2 border-2 px-3.5 py-3">
              <img src={iconSearch} alt="" width={18} height={18} />
              <input
                autoFocus
                type="search"
                aria-label="음식 이름 검색"
                placeholder="음식 이름을 적어 주세요"
                value={query}
                className="text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 bg-transparent text-base font-medium outline-none [&::-webkit-search-cancel-button]:hidden"
                onChange={(event) => setQuery(event.target.value)}
              />
              {/* 비우기. 이미 비었으면 검색 닫기 */}
              <button
                type="button"
                aria-label={query ? '검색어 지우기' : '검색 닫기'}
                onClick={() => (query ? setQuery('') : setSearching(false))}
              >
                <img src={iconClear} alt="" width={18} height={18} />
              </button>
            </div>

            {results.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {results.map((food) => (
                  <FoodChip
                    key={food.name}
                    name={food.name}
                    selected={selected.includes(food.name)}
                    onClick={() => pickSearched(food)}
                  />
                ))}
              </div>
            )}
            {searchStatus === 'error' && results.length === 0 && (
              <p className="text-grey-600 py-5 text-center text-sm">
                검색하지 못했어요. 잠시 후 다시 해 주세요.
              </p>
            )}
            {searchStatus === 'done' && results.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-5 text-center">
                <p className="text-t6 text-grey-900 font-bold">식품 DB에서 찾지 못했어요</p>
                <p className="text-grey-600 text-sm leading-relaxed">
                  직접 만든 음식이면 내 음식으로 추가해 두세요.
                  <br />
                  다음부터는 바로 고를 수 있어요.
                </p>
                <button
                  type="button"
                  className="border-grey-300 text-grey-800 flex items-center gap-1.5 rounded-full border py-2.5 pr-4.5 pl-4 text-sm leading-normal font-bold"
                  onClick={() => setAddingName(keyword)}
                >
                  <img src={iconPlusMd} alt="" width={16} height={16} />‘{keyword}’ 추가
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-grey-800 text-sm leading-normal font-bold">
              {editing || aiChips ? '음식' : '최근 먹은 음식'}
            </p>
            <div className="flex flex-wrap gap-2">
              {chips.map((name) => (
                <FoodChip
                  key={name}
                  name={name}
                  selected={selected.includes(name)}
                  onClick={() => toggle(name)}
                />
              ))}
              <button
                type="button"
                className="bg-grey-100 text-grey-700 flex items-center gap-1 rounded-full border-2 border-transparent px-3.5 py-2 text-sm leading-normal font-bold"
                onClick={() => setSearching(true)}
              >
                <img src={iconSearchSm} alt="" width={14} height={14} />
                {aiChips ? '직접 검색' : '이름·제품 검색'}
              </button>
            </div>
            {hasProduct && <ProductReviewToggle />}
            {historyFood && (
              <button
                type="button"
                className="text-t7 text-grey-600 self-start font-medium"
                onClick={() => navigate(foodHistoryPath(historyFood, meal.id))}
              >
                {historyFood} 먹은 날 {countEaten(historyFood)}번 · 지난 기록 보기 ›
              </button>
            )}

            {/* 주식을 고른 뒤에만 양 표시. 여러 개면 어느 음식 양인지 함께 표시 */}
            {staple && (
              <>
                <p className="text-grey-800 text-sm leading-normal font-bold">
                  {selected.length > 1 ? `${staple.name} 양` : '양'}
                </p>
                {servingGrams && gramFirst ? (
                  <>
                    {gramField}
                    <div className="flex flex-col gap-2">
                      <p className="text-body-3 text-grey-600 leading-normal font-normal">
                        또는 인분으로 적기
                      </p>
                      {portionChips}
                    </div>
                  </>
                ) : (
                  <>
                    {portionChips}
                    {!!servingGrams && (
                      <div className="flex flex-col gap-2">
                        <p className="text-body-3 text-grey-600 leading-normal font-normal">
                          또는 그램으로 적기 · 저울을 쓴다면 (선택)
                        </p>
                        {gramField}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {nutritionItems.length > 0 && (
              <NutritionCard
                items={nutritionItems}
                edits={nutritionEdits}
                onEditsChange={setNutritionEdits}
                onShowSource={setSourceItem}
              />
            )}
          </>
        )}

        <button
          type="button"
          disabled={selected.length === 0}
          className="text-subtitle-1 disabled:bg-grey-100 disabled:text-grey-400 bg-primary h-14 rounded-xl leading-none text-white"
          onClick={() => onSaved(selected, savedPortion, nutritionEdits, stapleGrams)}
        >
          {editing
            ? '수정 저장'
            : (formatSaveLabel(selected, foods, savedPortion, stapleGrams) ?? '음식을 골라 주세요')}
        </button>
        {editing && onDelete && (
          <button
            type="button"
            className="text-body-2 -mt-1.5 h-11 font-medium text-red-700"
            onClick={onDelete}
          >
            이 기록 지우기
          </button>
        )}
      </BottomSheet>

      {/* 시트 밖에 둬야 transform 영향 없이 화면 기준으로 뜸 */}
      {sourceItem && <NutritionSourceSheet item={sourceItem} onClose={closeSource} />}
      {guideOpen && <MealGuideSheet onClose={closeGuide} />}
      {discardOpen && (
        <ConfirmDialog
          title="고른 음식을 버릴까요?"
          description="지금 나가면 고른 음식이 사라져요. 저장은 안 돼요."
          confirmLabel="계속 담기"
          singleAction
          link={{
            label: discardTo === 'retake' ? '버리고 다시 찍기' : '버리고 나가기',
            onClick: discardTo === 'retake' ? () => onRetake?.() : onClose,
          }}
          onConfirm={() => setDiscardOpen(false)}
          onClose={() => setDiscardOpen(false)}
        />
      )}
    </>
  )
}

export default MealContentSheet
