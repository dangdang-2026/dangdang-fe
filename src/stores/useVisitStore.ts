import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getErrorCode } from '@/api/axios'
import {
  createVisit,
  createVisitNote,
  createVisitQuestion,
  deleteVisit,
  deleteVisitQuestion,
  getAllVisits,
  getVisitNotes,
  getVisitQuestions,
  updateVisitAt,
  updateVisitNote,
  type QuestionSource,
  type VisitQuestionResponse,
  type VisitResponse,
} from '@/api/visits'
import { syncHospitals, useHospitalStore } from '@/stores/useHospitalStore'
import type { Question } from '@/types/visit'
import { startOfDay } from '@/utils/date'

// 지금 진료 일정이 아닌 병원의 다음 진료. visitId는 서버 일정 번호(아직 없으면 null)
export type SiteVisit = { visitId: string | null; visitAt: string | null }

type VisitState = {
  // 다음 진료 일정의 서버 id. 질문 · 메모를 여기에 붙임
  visitId: string | null
  // 다음 진료 일시. 모르면 null
  nextVisitAt: string | null
  // 다음 진료 일정의 병원 번호. 없으면 대표 병원으로 보여 줌
  visitCareSiteId: string | null
  // 지나간 진료일. 달력에 진료 태그로(D-13)
  pastVisits: string[]
  // 병원 번호별 다음 진료. 지금 진료 일정의 병원은 nextVisitAt을 씀
  siteVisits: Record<string, SiteVisit>
  // 진료 탭 첫 진입에 다음 진료일을 물어봤는지
  asked: boolean
  questions: Question[]
  // 진료 후 메모. 나갔다 와도 이어 쓰게 남겨 둠, AI 정리를 마치면 비움
  note: string
  // 메모를 저장한 진료 일정 · 서버 메모 id. 아직 안 남겼으면 null
  noteVisitId: string | null
  noteId: string | null
  // 서버에 아직 안 남긴 글이 있음
  noteDirty: boolean
  // visited면 지금 진료를 다녀온 것으로 보고 지난 진료에 남김
  setNextVisit: (at: string | null, visited?: boolean) => void
  setNote: (note: string) => void
  // 기기 질문 id를 돌려줌
  addQuestion: (text: string, now?: Date) => string
  removeQuestion: (id: string) => void
  // 지운 질문을 원래 자리에 되돌림
  restoreQuestion: (question: Question, index: number) => void
}

// 서버 진료 일정을 기기에도 둠
export const useVisitStore = create<VisitState>()(
  persist(
    (set) => ({
      visitId: null,
      nextVisitAt: null,
      visitCareSiteId: null,
      pastVisits: [],
      siteVisits: {},
      asked: false,
      questions: [],
      note: '',
      noteVisitId: null,
      noteId: null,
      noteDirty: false,
      // 다녀온 진료일을 새 날짜로 바꾸면 지난 진료일에 남김
      setNextVisit: (at, markVisited = false) =>
        set((state) => {
          const previous = state.nextVisitAt
          const visited =
            previous && previous !== at && (markVisited || new Date(previous) < new Date())
          return {
            nextVisitAt: at,
            asked: true,
            pastVisits:
              visited && !state.pastVisits.includes(previous)
                ? [...state.pastVisits, previous]
                : state.pastVisits,
          }
        }),
      setNote: (note) => set({ note, noteDirty: true }),
      addQuestion: (text, now = new Date()) => {
        const id = crypto.randomUUID()
        set((state) => ({
          questions: [...state.questions, { id, text, createdAt: now.toISOString() }],
        }))
        return id
      },
      removeQuestion: (id) =>
        set((state) => ({ questions: state.questions.filter((item) => item.id !== id) })),
      restoreQuestion: (question, index) =>
        set((state) => {
          const questions = [...state.questions]
          questions.splice(index, 0, question)
          return { questions }
        }),
    }),
    { name: 'dangdang-visit' },
  ),
)

// 진료일 저장 진행 상태. 저장 중엔 서버 진료 기간이 바뀌기 전이라 기다리고, 끝날 때마다 version을 올려 다시 받음
export const useVisitSaveStore = create<{ saving: number; version: number }>()(() => ({
  saving: 0,
  version: 0,
}))

// 다녀온 진료일을 새 날짜로 바꾸는지. 그러면 지난 일정은 남기고 새 일정을 만듦
const isNewVisit = (previous: string | null, at: string | null, now = new Date()) =>
  !!previous && new Date(previous) < now && previous !== at

// 대표 병원 서버 id. 서버에 없는 병원이면 null
function getPrimaryCareSiteId() {
  const id = Number(useHospitalStore.getState().hospitals[0]?.id)
  return Number.isFinite(id) ? id : null
}

// 지금 일정의 병원 번호(숫자). 없거나 내 병원 목록에서 지웠으면 null
function visitCareSiteNo() {
  const { visitCareSiteId } = useVisitStore.getState()
  const id = Number(visitCareSiteId)
  const kept = useHospitalStore.getState().hospitals.some((item) => item.id === visitCareSiteId)
  return visitCareSiteId && kept && Number.isFinite(id) ? id : null
}

// 다음 진료일 정하기 · 바꾸기 · 모름. 화면엔 바로 바꾸고 서버에 못 남기면 되돌림
// visited: 진료 후 메모에서 정한 날이라 지금 진료는 다녀온 것. 시각이 안 지났어도 새 진료로
export async function saveNextVisit(at: string | null, { visited = false } = {}) {
  const before = useVisitStore.getState()
  before.setNextVisit(at, visited)
  const moving =
    (visited && !!before.nextVisitAt && before.nextVisitAt !== at) ||
    isNewVisit(before.nextVisitAt, at)
  useVisitSaveStore.setState((state) => ({ saving: state.saving + 1 }))
  try {
    // 질문 · 메모가 붙일 일정을 만드는 중일 수 있어 차례를 기다림
    await enqueue(async () => {
      const visitId = useVisitStore.getState().visitId
      const saved =
        visitId && !moving
          ? await updateVisitAt(visitId, at)
          : // 다녀온 일정을 옮기면 그 일정의 병원으로, 처음이면 대표 병원
            await createVisit(visitCareSiteNo() ?? getPrimaryCareSiteId(), at)
      useVisitStore.setState({
        visitId: String(saved.visitId),
        visitCareSiteId: saved.careSiteId === null ? null : String(saved.careSiteId),
      })
      if (!moving || !visitId) return
      // 메모는 다녀온 진료 것이라 새 진료에선 빈 메모로
      useVisitStore.setState({ note: '', noteVisitId: null, noteId: null, noteDirty: false })
      // 남은 질문은 새 진료로 옮김. 실패해도 일정은 저장된 것
      // 같은 차례 안에서 옮겨야 그사이 적은 질문이 두 번 옮겨지지 않음
      await moveQuestions(String(saved.visitId)).catch(() => {})
    })
  } catch (error) {
    useVisitStore.setState({
      nextVisitAt: before.nextVisitAt,
      pastVisits: before.pastVisits,
      asked: before.asked,
    })
    throw error
  } finally {
    useVisitSaveStore.setState((state) => ({
      saving: state.saving - 1,
      version: state.version + 1,
    }))
  }
}

// 병원 하나의 다음 진료를 기기에 씀. 일정도 날짜도 없으면 뺌
function setSiteVisit(hospitalId: string, site: SiteVisit) {
  useVisitStore.setState((state) => {
    const siteVisits = { ...state.siteVisits }
    if (site.visitId || site.visitAt) siteVisits[hospitalId] = site
    else delete siteVisits[hospitalId]
    return { siteVisits }
  })
}

// 같은 시각인지(서버 · 기기 시각 글자 모양이 달라도)
export const sameTime = (a: string | null, b: string | null) =>
  (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null)

// 없는 진료 일정(다른 기기에서 지웠거나 병원을 지울 때 같이 지워짐)
const VISIT_NOT_FOUND = 'VISIT_40401'

// 지금 진료 일정이 아닌 병원의 다음 진료일 정하기 · 바꾸기 · 미정. 화면엔 바로 바꾸고 못 남기면 되돌림
// 미정이면 날짜만 든 그 병원 일정을 지움(날짜 미정 일정이 지금 진료로 잡히지 않게)
export async function saveSiteVisit(hospitalId: string, at: string | null) {
  const before = useVisitStore.getState().siteVisits[hospitalId]
  if (sameTime(before?.visitAt ?? null, at)) return
  setSiteVisit(hospitalId, { visitId: before?.visitId ?? null, visitAt: at })
  try {
    // 일정 번호는 차례 안에서 읽어 빠르게 두 번 고쳐도 일정이 두 개 생기지 않게
    await enqueue(async () => {
      const visitId = useVisitStore.getState().siteVisits[hospitalId]?.visitId ?? null
      let savedId: string | null = null
      if (visitId && at) {
        savedId = await updateVisitAt(visitId, at)
          .then((saved) => String(saved.visitId))
          .catch((error) => {
            if (getErrorCode(error) !== VISIT_NOT_FOUND) throw error
            return null
          })
      } else if (visitId) {
        await deleteVisit(visitId).catch((error) => {
          if (getErrorCode(error) !== VISIT_NOT_FOUND) throw error
        })
      }
      if (at && !savedId) savedId = String((await createVisit(Number(hospitalId), at)).visitId)
      setSiteVisit(hospitalId, { visitId: savedId, visitAt: at })
    })
  } catch (error) {
    const latest = useVisitStore.getState().siteVisits[hospitalId]
    setSiteVisit(hospitalId, {
      visitId: latest?.visitId ?? before?.visitId ?? null,
      visitAt: before?.visitAt ?? null,
    })
    throw error
  }
}

// 가장 늦은 일정: 날짜 미정이 있으면 가장 최근에 만든 것, 없으면 가장 늦은 날짜
function pickLatest(visits: VisitResponse[]) {
  const undated = visits
    .filter((visit) => !visit.visitAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (undated[0]) return undated[0]
  return [...visits].sort((a, b) => (b.visitAt ?? '').localeCompare(a.visitAt ?? ''))[0] ?? null
}

// 지금 진료 일정: 지금 일정의 병원(처음이거나 지워졌으면 대표 병원) 일정 중 가장 늦은 것
// 다른 병원 진료일이 더 늦어도 지금 진료로 바뀌지 않게
async function pickCurrent(visits: VisitResponse[], keepLocal: boolean) {
  const { visitId } = useVisitStore.getState()
  const stored = keepLocal ? visits.find((visit) => String(visit.visitId) === visitId) : undefined
  // 앱을 켜자마자 진료 탭이면 병원 목록이 아직 없을 수 있어, 대표 병원을 알아야 할 때만 먼저 받음
  const needsPrimary = !stored && visits.some((visit) => visit.careSiteId !== null)
  if (needsPrimary && useHospitalStore.getState().hospitals.length === 0) {
    await syncHospitals().catch(() => {})
  }
  const careSiteId = stored ? stored.careSiteId : getPrimaryCareSiteId()
  const same = visits.filter(
    (visit) => visit.careSiteId === null || visit.careSiteId === careSiteId,
  )
  return pickLatest(same.length > 0 ? same : visits)
}

// 지금 일정이 아닌 병원마다 오늘 이후 가장 이른 진료일
function pickSiteVisits(visits: VisitResponse[], current: VisitResponse | null, now = new Date()) {
  const from = startOfDay(now).toISOString()
  const sites: Record<string, SiteVisit> = {}
  for (const visit of visits) {
    if (visit === current || visit.careSiteId === null || !visit.visitAt) continue
    if (new Date(visit.visitAt).toISOString() < from) continue
    const key = String(visit.careSiteId)
    const prev = sites[key]?.visitAt
    if (!prev || new Date(visit.visitAt) < new Date(prev)) {
      sites[key] = { visitId: String(visit.visitId), visitAt: visit.visitAt }
    }
  }
  return sites
}

// 연동 전에 기기에만 적은 다른 병원 진료일을 서버 일정으로 옮김. 옮긴 병원은 기기 값을 비움
async function moveLocalSiteVisits(sites: Record<string, SiteVisit>, currentSiteId: string | null) {
  const from = startOfDay(new Date())
  const moved: string[] = []
  for (const hospital of useHospitalStore.getState().hospitals) {
    const at = hospital.nextVisitAt
    if (!at || hospital.id === currentSiteId || sites[hospital.id]) continue
    if (!isServerId(hospital.id) || new Date(at) < from) {
      moved.push(hospital.id)
      continue
    }
    const saved = await createVisit(Number(hospital.id), at).catch(() => null)
    if (!saved) continue
    sites[hospital.id] = { visitId: String(saved.visitId), visitAt: saved.visitAt }
    moved.push(hospital.id)
  }
  if (moved.length === 0) return
  useHospitalStore.setState((state) => ({
    hospitals: state.hospitals.map((item) =>
      moved.includes(item.id) ? { ...item, nextVisitAt: null } : item,
    ),
  }))
}

// 연동 전에 기기에만 적은 진료일을 서버로 옮김. 지난 진료일 먼저, 다음 진료일은 마지막
async function moveLocalVisits() {
  const { pastVisits, nextVisitAt, asked } = useVisitStore.getState()
  const careSiteId = getPrimaryCareSiteId()
  for (const at of pastVisits) await createVisit(careSiteId, at)
  if (nextVisitAt || asked) await createVisit(careSiteId, nextVisitAt)
}

// 서버 일정으로 다음 진료일 · 지난 진료일을 맞춤
// 새로 로그인하면 기기에 남은 건 다른 계정 것일 수 있어 버림
export function syncVisits(keepLocal = true) {
  // 질문 · 메모 저장 중에 만든 일정을 놓치지 않게 차례로
  return enqueue(() => loadVisits(keepLocal))
}

// 병원을 지운 뒤 서버 일정으로 다시 맞춤. 그 병원의 다가오는 · 날짜 미정 일정은 서버가 같이 지움
// 지운 일정이 기기 값으로 되살아나지 않게 서버로 옮기지 않고, 다른 병원 일정은 서버 값 그대로
export function reloadVisitsAfterCareSiteDelete(careSiteId: string) {
  return enqueue(async () => {
    const { visitCareSiteId, nextVisitAt } = useVisitStore.getState()
    const upcoming = !nextVisitAt || new Date(nextVisitAt) > new Date()
    if (visitCareSiteId === careSiteId && upcoming) {
      useVisitStore.setState({ visitId: null, nextVisitAt: null, visitCareSiteId: null })
    }
    await loadVisits(true, false)
  }).then(() => {
    void Promise.all([syncQuestions(), syncVisitNote()]).catch(() => {})
  })
}

async function loadVisits(keepLocal: boolean, moveLocal = keepLocal) {
  let visits = await getAllVisits()
  if (visits.length === 0 && moveLocal) {
    const { pastVisits, nextVisitAt } = useVisitStore.getState()
    if (pastVisits.length > 0 || nextVisitAt) {
      await moveLocalVisits()
      visits = await getAllVisits()
    }
  }
  const current = await pickCurrent(visits, keepLocal)
  const siteVisits = pickSiteVisits(visits, current)
  const currentSiteId =
    current?.careSiteId != null
      ? String(current.careSiteId)
      : (useHospitalStore.getState().hospitals[0]?.id ?? null)
  if (keepLocal) await moveLocalSiteVisits(siteVisits, currentSiteId)
  // 다른 병원 진료일은 저장 중이어도 서버 값으로(저장 차례가 끝나면 그 값으로 다시 씀)
  useVisitStore.setState({ siteVisits })
  // 진료일을 저장하는 중이면 고른 날짜는 옛 서버 값으로 덮지 않고 일정 · 병원만 이음(일정을 두 번 만들지 않게)
  if (useVisitSaveStore.getState().saving > 0) {
    if (current && !useVisitStore.getState().visitId) {
      useVisitStore.setState({
        visitId: String(current.visitId),
        visitCareSiteId: current.careSiteId != null ? String(current.careSiteId) : null,
      })
    }
    return
  }
  useVisitStore.setState((state) => ({
    visitId: current ? String(current.visitId) : null,
    nextVisitAt: current?.visitAt ?? null,
    visitCareSiteId: current?.careSiteId != null ? String(current.careSiteId) : null,
    pastVisits: visits
      .filter((visit) => visit !== current && visit.visitAt)
      .map((visit) => visit.visitAt as string),
    // 일정이 하나라도 있으면 이미 물어본 것
    asked: (keepLocal && state.asked) || visits.length > 0,
  }))
}

// 질문 등록 · 삭제 · 옮기기를 차례로. 같은 질문을 만들기 전에 지우거나 일정이 두 번 생기지 않게
let queue: Promise<unknown> = Promise.resolve()

function enqueue<T>(job: () => Promise<T>) {
  const next = queue.then(job)
  queue = next.catch(() => {})
  return next
}

const isServerId = (id: string) => /^\d+$/.test(id)

const toQuestion = (item: VisitQuestionResponse): Question => ({
  id: String(item.questionId),
  text: item.content,
  createdAt: item.createdAt,
  sortOrder: item.sortOrder,
  ...(item.sourceCardId != null && { cardId: String(item.sourceCardId) }),
  ...(item.sourceCardWithdrawn && { cardWithdrawn: true }),
})

// 질문을 붙일 진료 일정. 없으면 날짜 미정 일정을 만듦
async function ensureVisitId() {
  const { visitId } = useVisitStore.getState()
  if (visitId) return visitId
  const saved = await createVisit(getPrimaryCareSiteId(), null)
  useVisitStore.setState({ visitId: String(saved.visitId), asked: true })
  return String(saved.visitId)
}

// 당당이 답(VISIT_40405) · 출처 카드(VISIT_40406)를 서버가 못 알아봄
const SOURCE_ERRORS = ['VISIT_40405', 'VISIT_40406']

// 기기 질문의 출처. 내려간 카드는 서버가 거절해 출처 없이
const cardSource = (question: Question): QuestionSource =>
  question.cardWithdrawn ? {} : { cardId: question.cardId }

// 질문 등록. 출처를 서버가 못 알아보면 출처 없이 다시, 카드가 내려갔으면 cardGone
async function createWithSource(
  visitId: string,
  text: string,
  sortOrder: number | undefined,
  source: QuestionSource,
) {
  try {
    return { saved: await createVisitQuestion(visitId, text, sortOrder, source), cardGone: false }
  } catch (error) {
    const code = getErrorCode(error) ?? ''
    if (!SOURCE_ERRORS.includes(code)) throw error
    const saved = await createVisitQuestion(visitId, text, sortOrder)
    return { saved, cardGone: code === 'VISIT_40406' && !!source.cardId }
  }
}

// 기기 질문을 서버 질문으로 바꿔 끼움. 내려간 카드 질문은 카드 번호 · 내려간 표시를 기기에 남김
function replaceQuestion(question: Question, saved: VisitQuestionResponse, cardGone = false) {
  const withdrawn = (question.cardWithdrawn || cardGone) && !!question.cardId
  useVisitStore.setState((state) => ({
    questions: state.questions.map((item) =>
      item.id === question.id
        ? {
            ...toQuestion(saved),
            ...(withdrawn && { cardId: question.cardId, cardWithdrawn: true }),
          }
        : item,
    ),
  }))
}

// 등록 차례를 기다리는 기기 질문. 동기화가 출처 없이 먼저 올리지 않게
const posting = new Set<string>()

// 기기 질문 하나를 서버에 등록
async function postQuestion(localId: string, sortOrder?: number, source: QuestionSource = {}) {
  const question = useVisitStore.getState().questions.find((item) => item.id === localId)
  // 등록 전에 지운 질문
  if (!question) return
  const visitId = await ensureVisitId()
  const { saved, cardGone } = await createWithSource(visitId, question.text, sortOrder, source)
  replaceQuestion({ ...question, cardId: question.cardId ?? source.cardId }, saved, cardGone)
}

// 기기 질문 등록을 차례에 넣음. 못 남기면 화면에서 뺌
async function enqueuePost(localId: string, sortOrder?: number, source: QuestionSource = {}) {
  posting.add(localId)
  try {
    await enqueue(() => postQuestion(localId, sortOrder, source))
  } catch (error) {
    useVisitStore.getState().removeQuestion(localId)
    throw error
  } finally {
    posting.delete(localId)
  }
}

// 물어볼 것 추가. 화면엔 바로 넣고 서버에 못 남기면 뺌. 당당이 답에서 왔으면 답 번호도 함께
export async function saveQuestion(text: string, source: QuestionSource = {}) {
  const localId = useVisitStore.getState().addQuestion(text)
  await enqueuePost(localId, undefined, source)
}

// 물어볼 것 지우기. 화면에서 바로 빼고 서버에 못 지우면 되돌림
export async function deleteQuestion(question: Question, index: number) {
  useVisitStore.getState().removeQuestion(question.id)
  try {
    await enqueue(async () => {
      const { visitId } = useVisitStore.getState()
      if (visitId && isServerId(question.id)) await deleteVisitQuestion(visitId, question.id)
      // 앞선 동기화가 서버 목록으로 다시 넣었을 수 있어 한 번 더 뺌
      useVisitStore.getState().removeQuestion(question.id)
    })
  } catch (error) {
    useVisitStore.getState().restoreQuestion(question, index)
    throw error
  }
}

// 지운 질문 되돌리기. 원래 순서로 다시 등록
export async function restoreDeletedQuestion(question: Question, index: number) {
  const localId = crypto.randomUUID()
  useVisitStore.getState().restoreQuestion({ ...question, id: localId }, index)
  // 카드뉴스에서 담은 질문이면 출처 카드도 그대로(이미 내려간 카드면 출처 없이)
  await enqueuePost(localId, question.sortOrder, cardSource(question))
}

// 다녀온 일정의 질문을 새 일정에 복사. 지난 일정에도 남겨 그때 리포트에 질문이 보이게
// 중간에 끊기면 못 옮긴 질문은 기기 질문으로 돌려 다음 동기화 때 새 일정에 올림
async function moveQuestions(toVisitId: string) {
  const left = [...useVisitStore.getState().questions]
  try {
    while (left.length > 0) {
      const question = left[0]
      const { saved, cardGone } = await createWithSource(
        toVisitId,
        question.text,
        question.sortOrder,
        cardSource(question),
      )
      replaceQuestion(question, saved, cardGone)
      left.shift()
    }
  } catch (error) {
    const ids = new Set(left.map((item) => item.id))
    useVisitStore.setState((state) => ({
      questions: state.questions.map((item) =>
        ids.has(item.id) ? { ...item, id: crypto.randomUUID() } : item,
      ),
    }))
    throw error
  }
}

// 지금 진료 일정의 질문으로 맞춤. 연동 전에 기기에만 적은 질문은 서버로 옮김
// 새로 로그인하면 기기에 남은 질문은 다른 계정 것일 수 있어 버림
export function syncQuestions(keepLocal = true) {
  return enqueue(async () => {
    const before = useVisitStore.getState().questions
    const local = keepLocal ? before : []
    const { visitId } = useVisitStore.getState()
    let server = visitId ? await getVisitQuestions(visitId) : []
    // 등록 차례를 기다리는 질문은 그 차례에서 출처와 함께 올림
    const unsent = local.filter((item) => !isServerId(item.id) && !posting.has(item.id))
    // 서버엔 카드 번호를 못 남긴 내려간 카드 질문. 같은 질문 번호에 표시를 이어 붙임
    const withdrawn = new Map(
      local.filter((item) => item.cardWithdrawn).map((item) => [item.id, item.cardId]),
    )
    if (unsent.length > 0) {
      const target = await ensureVisitId()
      for (const item of unsent) {
        const { saved, cardGone } = await createWithSource(
          target,
          item.text,
          item.sortOrder,
          cardSource(item),
        )
        if ((item.cardWithdrawn || cardGone) && item.cardId) {
          withdrawn.set(String(saved.questionId), item.cardId)
        }
      }
      server = await getVisitQuestions(target)
    }
    const fromServer = server.map((item): Question => {
      const question = toQuestion(item)
      const cardId = withdrawn.get(question.id)
      return cardId && !question.cardId ? { ...question, cardId, cardWithdrawn: true } : question
    })
    // 받는 사이 새로 적었거나 등록 차례를 기다리는 질문은 남김
    useVisitStore.setState((state) => ({
      questions: [
        ...fromServer,
        ...state.questions.filter(
          (item) =>
            !isServerId(item.id) &&
            (posting.has(item.id) || !before.some((seen) => seen.id === item.id)),
        ),
      ],
    }))
  })
}

// 진료 후 메모를 지금 진료 일정에 남김. 같은 진료면 고치고, 처음이면 등록
export function saveVisitNote() {
  // 부른 때의 글 · 진료를 남김. 기다리는 사이 새 진료로 넘어가도 원래 진료에 남게
  const { note, noteDirty, noteId, noteVisitId, visitId } = useVisitStore.getState()
  const content = note.trim()
  if (!noteDirty || !content) return Promise.resolve()
  return enqueue(async () => {
    const target = noteVisitId ?? visitId ?? (await ensureVisitId())
    // 앞서 기다리던 저장이 메모를 만들었으면 그 번호로 고침. 두 번 만들지 않게
    const latest = useVisitStore.getState()
    const id =
      latest.noteVisitId === target && latest.noteId
        ? latest.noteId
        : noteVisitId === target
          ? noteId
          : null
    const saved = id
      ? await updateVisitNote(target, id, content)
      : await createVisitNote(target, content)
    useVisitStore.setState((state) =>
      // 새 진료로 넘어가 메모가 비워졌으면 그대로 둠
      state.note === '' && state.noteId === null && note !== ''
        ? state
        : {
            noteVisitId: target,
            noteId: String(saved.noteId),
            // 보내는 사이 또 고쳤으면 다음에 다시
            noteDirty: state.note !== note,
          },
    )
  })
}

// 정리를 마친 메모를 작성창에서 비움. 다음에 쓰면 새 메모로 등록
export function clearVisitNote() {
  useVisitStore.setState({ note: '', noteVisitId: null, noteId: null, noteDirty: false })
}

// 지금 진료 일정의 마지막 메모로 맞춤. 안 남긴 글은 기기 값 유지 후 서버로
// 새로 로그인하면 기기에 남은 메모는 다른 계정 것일 수 있어 버림
export async function syncVisitNote(keepLocal = true) {
  if (!keepLocal) {
    useVisitStore.setState({ note: '', noteVisitId: null, noteId: null, noteDirty: false })
  }
  const { visitId } = useVisitStore.getState()
  const latest = visitId ? (await getVisitNotes(visitId)).at(-1) : undefined
  // AI 정리를 마친 메모는 끝난 것이라 작성창에 다시 채우지도, 새 글로 덮지도 않음
  const last = latest && !latest.aiExtract ? latest : undefined
  const local = useVisitStore.getState()
  // 연동 전에 적은 메모도 안 남긴 글로 봄
  const dirty = local.noteDirty || (!!local.note.trim() && !local.noteId)
  if (dirty) {
    // 다른 진료에 쓰던 메모면 그 진료 · 메모 번호를 그대로 둠(지금 진료 메모를 덮지 않게)
    const sameVisit = !local.noteVisitId || local.noteVisitId === visitId
    useVisitStore.setState({
      noteDirty: true,
      ...(last && visitId && sameVisit
        ? { noteVisitId: visitId, noteId: String(last.noteId) }
        : {}),
    })
    await saveVisitNote()
    return
  }
  useVisitStore.setState(
    last && visitId
      ? { note: last.content, noteVisitId: visitId, noteId: String(last.noteId), noteDirty: false }
      : { note: '', noteVisitId: null, noteId: null, noteDirty: false },
  )
}
