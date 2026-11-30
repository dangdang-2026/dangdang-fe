import { apiClient, type BaseResponse } from '@/api/axios'
import type {
  ChatCallAction,
  ChatMessage,
  ChatRisk,
  ChatSource,
  ChatUnknownReason,
  ServerRecordsCard,
} from '@/types/chat'

// 백엔드 ChatKind
type ChatKind =
  | 'QUESTION'
  | 'RECORDS'
  | 'QUESTION_DRAFT'
  | 'INFO'
  | 'UNKNOWN'
  | 'RISK'
  | 'DOSE'
  | 'CONSENT_NEEDED'
  | 'FAILED'

// 백엔드 ChatMessageResponse. kind에 맞는 칸만 채워지고 나머지는 null
export type ChatMessageResponse = {
  id: number
  role: 'USER' | 'ASSISTANT'
  kind: ChatKind
  content: string
  records: ServerRecordsCard | null
  questionDraft: string | null
  sources: ChatSource[] | null
  actions: ChatCallAction[] | null
  // RISK일 때만 위급 안내 틀, UNKNOWN일 때만 이유. 예전 대화는 null
  risk?: ChatRisk | null
  reason?: ChatUnknownReason | null
  helpful: boolean | null
  createdAt: string
}

// 백엔드 ChatAskResponse. 보낸 말과 당당이 답 한 쌍
type ChatAskResponse = { question: ChatMessageResponse; answer: ChatMessageResponse }

const toFeedback = (helpful: boolean | null) =>
  helpful === null ? null : helpful ? ('yes' as const) : ('no' as const)

// 서버 대화 → 화면 말풍선. question은 다시 묻기 · 물어볼 말 정리에 쓰는 바로 앞 질문
export function toChatMessage(item: ChatMessageResponse, question: string): ChatMessage {
  const id = String(item.id)
  switch (item.kind) {
    case 'QUESTION':
      return { id, from: 'user', text: item.content }
    case 'RECORDS':
      return item.records
        ? { id, from: 'bot', kind: 'records', text: item.content, card: item.records }
        : { id, from: 'bot', kind: 'unknown', text: item.content, question }
    case 'QUESTION_DRAFT':
      return {
        id,
        from: 'bot',
        kind: 'draft',
        intro: item.content,
        text: item.questionDraft ?? question,
        added: false,
        chatMessageId: id,
      }
    case 'INFO':
      return {
        id,
        from: 'bot',
        kind: 'info',
        text: item.content,
        sources: item.sources ?? [],
        feedback: toFeedback(item.helpful),
      }
    case 'RISK':
    case 'DOSE':
      return {
        id,
        from: 'bot',
        kind: 'risk',
        text: item.content,
        actions: item.actions ?? [],
        dose: item.kind === 'DOSE',
        question,
        risk: item.risk ?? null,
      }
    case 'CONSENT_NEEDED':
      return { id, from: 'bot', kind: 'need-consent', question, reason: 'records' }
    case 'FAILED':
      return { id, from: 'bot', kind: 'fail', question }
    default:
      return {
        id,
        from: 'bot',
        kind: 'unknown',
        text: item.content,
        question,
        reason: item.reason ?? null,
      }
  }
}

// 서버가 AI 답을 15초까지 기다려서 기본 10초보다 넉넉히 30초
const ASK_TIMEOUT_MS = 30000

// 당당이에게 물어보기(500자). 국외 이전 동의가 없으면 403 AI_40301, 하루 30번 넘으면 429 AI_42901
// clientRequestId: 질문 번호. 같은 번호로 다시 보내면 AI를 다시 부르지 않고 남긴 답을 줌. 답 만드는 중이면 409 CHAT_40901
export async function askChat(content: string, clientRequestId?: string) {
  const { data } = await apiClient.post<BaseResponse<ChatAskResponse>>(
    '/chat/messages',
    { content, clientRequestId },
    { timeout: ASK_TIMEOUT_MS },
  )
  if (!data.data) throw new Error('챗봇 응답이 비어 있음')
  return {
    question: toChatMessage(data.data.question, content),
    answer: toChatMessage(data.data.answer, content),
  }
}

// 백엔드 ChatPageResponse. items는 최신이 먼저
type ChatPageResponse = {
  items: ChatMessageResponse[]
  size: number
  hasNext: boolean
  nextCursorId: number | null
}

// 대화 한 장(20개). 첫 장은 cursorId 없이, 다음 장은 받은 nextCursorId로. 화면용으로 오래된 순으로 뒤집음
export async function getChatMessages(cursorId?: number) {
  const { data } = await apiClient.get<BaseResponse<ChatPageResponse>>('/chat/messages', {
    params: { cursorId, size: 20 },
  })
  if (!data.data) throw new Error('대화 목록 응답이 비어 있음')
  const items = [...data.data.items].reverse()
  // 답마다 바로 앞 질문을 붙임. 장 경계에서 앞 질문이 없으면 빈 글
  let question = ''
  const messages = items.map((item) => {
    if (item.kind === 'QUESTION') question = item.content
    return toChatMessage(item, question)
  })
  return { messages, hasNext: data.data.hasNext, nextCursorId: data.data.nextCursorId }
}

// 대화 모두 지우기. 바로 지워지고 되돌릴 수 없음
export async function deleteChatMessages() {
  const { data } = await apiClient.delete<BaseResponse<{ deletedCount: number }>>('/chat/messages')
  return data.data?.deletedCount ?? 0
}

// 도움이 됐나요. 당당이 답에만 남길 수 있음
export async function rateChatMessage(id: string, helpful: boolean) {
  await apiClient.patch(`/chat/messages/${id}/feedback`, { helpful })
}
