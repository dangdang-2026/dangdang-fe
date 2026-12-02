import { apiClient, type BaseResponse } from '@/api/axios'
import type { ServerExtract } from '@/api/visitNote'

// 백엔드 VisitResponse. 날짜 미정이면 visitAt null
export type VisitResponse = {
  visitId: number
  careSiteId: number | null
  visitAt: string | null
  createdAt: string
  updatedAt: string
}

// 백엔드 VisitPageResponse. 진료 날짜 이른 순, 날짜 미정은 맨 뒤
type VisitPageResponse = {
  items: VisitResponse[]
  page: number
  size: number
  hasNext: boolean
}

// 한 번에 받을 최대 개수(서버 상한 100)
const PAGE_SIZE = 100

// 진료 일정 등록. 병원 · 날짜 모두 선택, 지난 날짜도 됨
export async function createVisit(careSiteId: number | null, visitAt: string | null) {
  const { data } = await apiClient.post<BaseResponse<VisitResponse>>('/visits', {
    careSiteId: careSiteId ?? undefined,
    visitAt: visitAt ?? undefined,
  })
  if (!data.data) throw new Error('진료 일정 등록 응답이 비어 있음')
  return data.data
}

// 내 진료 일정 전부
export async function getAllVisits() {
  const visits: VisitResponse[] = []
  let page = 0
  let hasNext = true
  while (hasNext) {
    const { data } = await apiClient.get<BaseResponse<VisitPageResponse>>('/visits', {
      params: { page, size: PAGE_SIZE },
    })
    if (!data.data) break
    visits.push(...data.data.items)
    hasNext = data.data.hasNext
    page += 1
  }
  return visits
}

// 진료 날짜 바꾸기. null이면 날짜 미정
export async function updateVisitAt(visitId: string, visitAt: string | null) {
  const { data } = await apiClient.patch<BaseResponse<VisitResponse>>(`/visits/${visitId}`, {
    visitAt,
  })
  if (!data.data) throw new Error('진료 일정 수정 응답이 비어 있음')
  return data.data
}

// 진료 일정 삭제. 그 일정의 질문 · 메모도 같이 지워짐
export async function deleteVisit(visitId: string) {
  await apiClient.delete(`/visits/${visitId}`)
}

// 백엔드 VisitQuestionResponse. sortOrder 작은 순 → 먼저 만든 순
export type VisitQuestionResponse = {
  questionId: number
  content: string
  source: 'USER' | 'CHATBOT' | 'CARD'
  sortOrder: number
  createdAt: string
  // 카드뉴스에서 담았으면 그 카드 번호
  sourceCardId?: number | null
  // 출처 카드가 내려갔으면 true
  sourceCardWithdrawn?: boolean
}

// 진료 질문 목록
export async function getVisitQuestions(visitId: string) {
  const { data } = await apiClient.get<BaseResponse<VisitQuestionResponse[]>>(
    `/visits/${visitId}/questions`,
  )
  return data.data ?? []
}

// 진료 질문 등록(500자). sortOrder를 안 보내면 맨 뒤
// chatMessageId: 당당이 「물어볼 말 정리」 답 번호(source CHATBOT), cardId: 카드뉴스에서 담은 카드 번호(source CARD). 둘 중 하나만
export type QuestionSource = { chatMessageId?: string; cardId?: string }

export async function createVisitQuestion(
  visitId: string,
  content: string,
  sortOrder?: number,
  source: QuestionSource = {},
) {
  const { data } = await apiClient.post<BaseResponse<VisitQuestionResponse>>(
    `/visits/${visitId}/questions`,
    {
      content,
      sortOrder,
      chatMessageId: source.chatMessageId ? Number(source.chatMessageId) : undefined,
      cardId: source.cardId ? Number(source.cardId) : undefined,
    },
  )
  if (!data.data) throw new Error('진료 질문 등록 응답이 비어 있음')
  return data.data
}

// 진료 질문 삭제. 이미 지운 질문이어도 200
export async function deleteVisitQuestion(visitId: string, questionId: string) {
  await apiClient.delete(`/visits/${visitId}/questions/${questionId}`)
}

// 백엔드 VisitNoteResponse
export type VisitNoteResponse = {
  noteId: number
  content: string
  // AI 정리 결과. 정리한 적 없거나 정리 뒤 메모를 고쳤으면 null, 예전 서버면 없음
  aiExtract?: ServerExtract | null
  createdAt: string
  updatedAt: string
}

// 진료 메모 목록. 먼저 쓴 순
export async function getVisitNotes(visitId: string) {
  const { data } = await apiClient.get<BaseResponse<VisitNoteResponse[]>>(
    `/visits/${visitId}/notes`,
  )
  return data.data ?? []
}

// 백엔드 VisitDetailResponse 중 메모 한 개 보기에 쓰는 칸
type VisitDetailResponse = VisitResponse & { notes: VisitNoteResponse[] }

// 진료 일정 하나와 그 메모(먼저 쓴 순)
export async function getVisitDetail(visitId: string) {
  const { data } = await apiClient.get<BaseResponse<VisitDetailResponse>>(`/visits/${visitId}`)
  if (!data.data) throw new Error('진료 일정 응답이 비어 있음')
  return data.data
}

// 백엔드 MyVisitNotePageResponse.Item. 메모 한 줄 + 그 진료의 날짜·병원 이름
export type MyVisitNote = {
  noteId: number
  visitId: number
  // 진료 날짜(한국) yyyy-MM-dd. 미정이면 null
  visitDate: string | null
  // 병원 이름. 안 골랐으면 null(지운 병원이어도 이름은 옴)
  careSiteName: string | null
  content: string
  createdAt: string
  // AI 정리 결과가 있으면 true('AI 정리' 배지용)
  aiExtract: boolean
}

// 백엔드 MyVisitNotePageResponse. 커서 페이지
type MyVisitNotePage = {
  items: MyVisitNote[]
  hasNext: boolean
  nextCursorAt: string | null
  nextCursorId: number | null
}

// 모아 보기는 한 번에 100개씩. 보통 한 번으로 끝나고, 더 많으면 커서로 이어 받음
const NOTE_PAGE_SIZE = 100

// 내 진료 메모 전부. 진료마다 부르던 걸 /me/visit-notes 한 번(넘치면 커서로 이어)으로. 메모 만든 시각 최신순(서버 순서)
export async function getAllVisitNotes() {
  const items: MyVisitNote[] = []
  // 커서는 둘 다 같이 보내야 함(하나만 보내면 서버 400). 첫 페이지는 둘 다 안 보냄
  let cursor: { cursorAt: string; cursorId: number } | undefined
  do {
    const { data } = await apiClient.get<BaseResponse<MyVisitNotePage>>('/me/visit-notes', {
      params: { size: NOTE_PAGE_SIZE, ...cursor },
    })
    const page = data.data
    if (!page) break
    items.push(...page.items)
    cursor =
      page.hasNext && page.nextCursorAt != null && page.nextCursorId != null
        ? { cursorAt: page.nextCursorAt, cursorId: page.nextCursorId }
        : undefined
  } while (cursor)
  return items
}

// 진료 메모 등록(5000자). 적은 그대로 저장, AI 정리는 안 돌림
export async function createVisitNote(visitId: string, content: string) {
  const { data } = await apiClient.post<BaseResponse<VisitNoteResponse>>(
    `/visits/${visitId}/notes`,
    { content },
  )
  if (!data.data) throw new Error('진료 메모 등록 응답이 비어 있음')
  return data.data
}

// 진료 메모 통째로 고치기
export async function updateVisitNote(visitId: string, noteId: string, content: string) {
  const { data } = await apiClient.patch<BaseResponse<VisitNoteResponse>>(
    `/visits/${visitId}/notes/${noteId}`,
    { content },
  )
  if (!data.data) throw new Error('진료 메모 수정 응답이 비어 있음')
  return data.data
}
