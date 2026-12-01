import { useEffect, useRef, useState } from 'react'
import { getErrorCode } from '@/api/axios'
import { findFoodInPhoto } from '@/api/foodPhoto'
import BottomSheet from '@/components/common/BottomSheet'
import MealContentSheet, { type PhotoAnalysis } from '@/components/meal/MealContentSheet'
import MyFoodForm from '@/components/meal/MyFoodForm'
import CameraScreen from '@/components/meal/photo/CameraScreen'
import PhotoConsentSheet from '@/components/meal/photo/PhotoConsentSheet'
import PhotoFindingScreen from '@/components/meal/photo/PhotoFindingScreen'
import PhotoResultScreen from '@/components/meal/photo/PhotoResultScreen'
import PhotoSearchScreen from '@/components/meal/photo/PhotoSearchScreen'
import PhotoTableScreen from '@/components/meal/photo/PhotoTableScreen'
import PhotoUnclearScreen from '@/components/meal/photo/PhotoUnclearScreen'
import { MEAL_LABEL } from '@/constants/glucose'
import { savePhotoConsent, useAiStore } from '@/stores/useAiStore'
import { useFoodStore } from '@/stores/useFoodStore'
import { useGlucoseStore } from '@/stores/useGlucoseStore'
import type { DetectedFood, TableItem } from '@/types/foodPhoto'
import type { Meal, MyFood, NutritionEdits, Portion } from '@/types/glucose'

type Step =
  | 'consent'
  | 'camera'
  | 'finding'
  | 'single'
  | 'table'
  | 'search'
  | 'myFood'
  | 'unclear'
  | 'name'
  | 'failed'

// 검색에서 고른 음식이 들어갈 곳. 한상은 고칠 줄 id, null이면 빠진 음식 추가
type SearchTarget = { mode: 'single' } | { mode: 'table'; id: string | null }

type MealWriteFlowProps = {
  meal: Meal
  onClose: () => void
  onSaved: (
    foods: string[],
    portion?: Portion,
    nutritionEdits?: NutritionEdits,
    stapleGrams?: number,
  ) => void
}

// 이미 적은 식사는 이름으로 고치기. 사진 동의를 안 물어봤으면 동의부터, 거절했으면 이름으로
function getFirstStep(meal: Meal, agreed: boolean | undefined): Step {
  if (meal.foods?.length) return 'name'
  // 간식은 사진 인식 없이 바로 이름으로 적기
  if (meal.type === 'snack') return 'name'
  if (agreed === undefined) return 'consent'
  return agreed ? 'camera' : 'name'
}

// 한상 음식마다 1등 후보로. 이름을 못 찾았거나 확인 필요는 체크 안 한 채로 시작
const toTableItem = (food: DetectedFood): TableItem => ({
  id: food.id,
  name: food.candidates[0] ?? '',
  candidates: food.candidates,
  portion: 'one',
  checked: !food.needsCheck && food.candidates.length > 0,
  needsCheck: food.needsCheck,
  fromAi: true,
  point: food.point,
  box: food.box,
})

// 식사 내용 적기 흐름(MEAL-02~04). 사진 → AI 후보 → 고른 것만 저장, 언제든 이름으로 적기
function MealWriteFlow({ meal, onClose, onSaved }: MealWriteFlowProps) {
  const photoConsent = useAiStore((state) => state.photo)
  const setConsent = useAiStore((state) => state.setConsent)
  const addMyFood = useFoodStore((state) => state.addMyFood)
  const rememberFood = useFoodStore((state) => state.rememberFood)
  const setMealPhotoInfo = useGlucoseStore((state) => state.setMealPhotoInfo)
  // 찾는 중에 이름으로 넘어가면 분석은 이어서 하고 식사 시트에 결과를 보여 줌(F-03·F-04)
  const [analysis, setAnalysis] = useState<Omit<PhotoAnalysis, 'photoUrl'> | null>(null)
  const handoffRef = useRef(false)
  // 문서가 바뀌어 다시 물어야 하면 안 고른 것처럼 동의부터
  const [step, setStep] = useState<Step>(() =>
    getFirstStep(meal, photoConsent?.reconsent ? undefined : photoConsent?.agreed),
  )
  // 사진은 기기 메모리에만. 흐름이 끝나면 지움
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  // 음식 하나(F-12): AI 후보 + 직접 고른 음식 칩
  const [candidates, setCandidates] = useState<string[]>([])
  const [chips, setChips] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  // 한상(F-13): 음식별 줄
  const [items, setItems] = useState<TableItem[]>([])
  const [portion, setPortion] = useState<Portion>('one')
  const [nutritionEdits, setNutritionEdits] = useState<NutritionEdits>({})
  const [searchTarget, setSearchTarget] = useState<SearchTarget>({ mode: 'single' })
  const [myFoodName, setMyFoodName] = useState('')
  // 다시 찍거나 이름으로 넘어가면 늦게 온 결과는 버림
  const requestRef = useRef(0)
  // 빠진 음식 줄 번호. 그릇을 빼도 겹치지 않게 늘기만 함
  const addedRef = useRef(0)

  useEffect(() => {
    if (!photoUrl) return
    return () => URL.revokeObjectURL(photoUrl)
  }, [photoUrl])

  const writeName = () => {
    if (step === 'finding') {
      handoffRef.current = true
      setAnalysis({ status: 'finding', candidates: [], preselect: [] })
    } else {
      requestRef.current += 1
    }
    setStep('name')
  }

  // 사진으로 찾은 후보·음식별 양을 끼니에 남기고 저장
  const saveWithPhotoInfo = (
    names: string[],
    savedPortion: Portion | undefined,
    info: Pick<Meal, 'aiCandidates' | 'portions'>,
    edits?: NutritionEdits,
    stapleGrams?: number,
  ) => {
    setMealPhotoInfo(meal.id, info)
    onSaved(names, savedPortion, edits, stapleGrams)
  }

  const handleCapture = async (photo: Blob) => {
    const request = ++requestRef.current
    handoffRef.current = false
    setAnalysis(null)
    setPhotoUrl(URL.createObjectURL(photo))
    setStep('finding')
    try {
      const { result, foods } = await findFoodInPhoto(photo)
      if (request !== requestRef.current) return
      // 후보 이름으로 식품코드 · 영양값을 다시 찾게 남김
      foods.forEach(rememberFood)
      const unclear = result.status === 'unclear' || result.foods.length === 0
      // 이미 식사 시트로 넘어갔으면 시트에 후보만 채움
      if (handoffRef.current) {
        if (unclear) {
          setAnalysis(null)
          return setStep('failed')
        }
        setAnalysis({
          status: 'found',
          // 한상은 그릇마다 1등만. 이름을 못 찾은 그릇은 빼고
          candidates:
            result.foods.length > 1
              ? [...new Set(result.foods.flatMap((food) => food.candidates.slice(0, 1)))]
              : result.foods[0].candidates,
          preselect: result.foods
            .filter((food) => !food.needsCheck)
            .map((food) => food.candidates[0]),
        })
        return
      }
      if (unclear) return setStep('unclear')
      setPortion('one')
      if (result.foods.length > 1) {
        setItems(result.foods.map(toTableItem))
        setStep('table')
        return
      }
      const [food] = result.foods
      setCandidates(food.candidates)
      setChips(food.candidates)
      // 1등 후보만 골라 둠. 애매하면 비워 두고 사용자가 고름
      setSelected(food.needsCheck ? [] : food.candidates.slice(0, 1))
      setStep('single')
    } catch (error) {
      if (request !== requestRef.current) return
      setAnalysis(null)
      // 서버에 사진 동의가 없으면 동의부터 다시
      setStep(getErrorCode(error) === 'FOOD_40301' && !handoffRef.current ? 'consent' : 'failed')
    }
  }

  const toggleChip = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    )
  }

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    )
  }

  const openSearch = (target: SearchTarget) => {
    setSearchTarget(target)
    setStep('search')
  }

  // 직접 고른 음식으로 AI 후보를 바꾸거나 빠진 음식으로 더함
  const pickSearched = (name: string) => {
    if (searchTarget.mode === 'single') {
      setChips((prev) => (prev.includes(name) ? prev : [...prev, name]))
      setSelected((prev) => [...prev.filter((item) => !candidates.includes(item)), name])
    } else if (searchTarget.id) {
      const { id } = searchTarget
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, name, checked: true, needsCheck: false } : item,
        ),
      )
    } else {
      setItems((prev) => [
        ...prev,
        {
          id: `added-${(addedRef.current += 1)}`,
          name,
          candidates: [],
          portion: 'one',
          checked: true,
          needsCheck: false,
          fromAi: false,
        },
      ])
    }
    setStep(searchTarget.mode)
  }

  // 내 음식을 추가하면 고른 음식에 넣고 결과 화면으로
  const handleAddMyFood = (food: MyFood) => {
    addMyFood(food)
    if (food.staple && food.portion) setPortion(food.portion)
    pickSearched(food.name)
  }

  const searchingItem =
    searchTarget.mode === 'table' ? items.find((item) => item.id === searchTarget.id) : undefined
  const mealLabel = MEAL_LABEL[meal.type]

  switch (step) {
    case 'consent':
      return (
        <PhotoConsentSheet
          onAgree={() => {
            // 찍는 동안 서버에 저장. 못 하면 분석 때 403으로 다시 물어봄
            savePhotoConsent(true).catch(() => {})
            setStep('camera')
          }}
          onDecline={() => {
            // 거절은 서버에 못 남겨도 다시 묻지 않음
            setConsent('photo', false)
            savePhotoConsent(false).catch(() => {})
            setStep('name')
          }}
          onClose={onClose}
        />
      )
    case 'camera':
      return (
        <CameraScreen
          mealLabel={mealLabel}
          onCapture={handleCapture}
          onWriteName={writeName}
          onClose={onClose}
        />
      )
    case 'finding':
      return <PhotoFindingScreen photoUrl={photoUrl!} onWriteName={writeName} onClose={onClose} />
    case 'unclear':
      return (
        <PhotoUnclearScreen
          photoUrl={photoUrl!}
          onRetake={() => setStep('camera')}
          onWriteName={writeName}
          onClose={onClose}
        />
      )
    case 'single':
      return (
        <PhotoResultScreen
          meal={meal}
          photoUrl={photoUrl!}
          chips={chips}
          topCandidate={candidates[0]}
          selected={selected}
          portion={portion}
          onToggle={toggleChip}
          onPortionChange={setPortion}
          onSearch={() => openSearch({ mode: 'single' })}
          nutritionEdits={nutritionEdits}
          onNutritionEditsChange={setNutritionEdits}
          onSave={(savedPortion, grams) =>
            saveWithPhotoInfo(
              selected,
              savedPortion,
              { aiCandidates: candidates },
              nutritionEdits,
              grams,
            )
          }
          onClose={onClose}
        />
      )
    case 'table':
      return (
        <PhotoTableScreen
          photoUrl={photoUrl!}
          items={items}
          onToggle={toggleItem}
          onChange={(id, name, itemPortion) =>
            setItems((prev) =>
              prev.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      name,
                      portion: itemPortion ?? item.portion,
                      checked: true,
                      needsCheck: false,
                    }
                  : item,
              ),
            )
          }
          onSearch={(id) => openSearch({ mode: 'table', id })}
          onRemove={(id) => setItems((prev) => prev.filter((item) => item.id !== id))}
          onSave={(portions, staplePortion) =>
            saveWithPhotoInfo(Object.keys(portions), staplePortion, {
              // AI가 준 1등 후보만. 직접 찾은 이름 · 빠진 음식은 빼고
              aiCandidates: [...new Set(items.flatMap((item) => item.candidates.slice(0, 1)))],
              portions,
            })
          }
          onClose={onClose}
        />
      )
    case 'search':
      return (
        <PhotoSearchScreen
          photoUrl={photoUrl!}
          topCandidate={
            searchTarget.mode === 'single' ? candidates[0] : searchingItem?.name || undefined
          }
          onPick={pickSearched}
          onAddMyFood={(name) => {
            setMyFoodName(name)
            setStep('myFood')
          }}
          onBack={() => setStep(searchTarget.mode)}
        />
      )
    case 'myFood':
      return (
        <BottomSheet label="내 음식 추가" onClose={onClose}>
          <MyFoodForm
            initialName={myFoodName}
            onBack={() => setStep('search')}
            onAdd={handleAddMyFood}
          />
        </BottomSheet>
      )
    case 'name':
    case 'failed':
      return (
        <MealContentSheet
          meal={meal}
          photoFailed={step === 'failed'}
          photoAnalysis={analysis && photoUrl ? { ...analysis, photoUrl } : undefined}
          onClose={onClose}
          onRetake={step === 'failed' ? () => setStep('camera') : undefined}
          onSaved={(names, savedPortion, edits, stapleGrams) =>
            analysis?.status === 'found'
              ? saveWithPhotoInfo(
                  names,
                  savedPortion,
                  { aiCandidates: analysis.candidates },
                  edits,
                  stapleGrams,
                )
              : onSaved(names, savedPortion, edits, stapleGrams)
          }
        />
      )
  }
}

export default MealWriteFlow
