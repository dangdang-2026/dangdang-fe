import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useNavigate } from 'react-router'
import { getErrorCode, isRetryableError } from '@/api/axios'
import { askChat, getChatMessages } from '@/api/chat'
import iconPhone from '@/assets/icons/chat/phone.svg'
import iconRecords from '@/assets/icons/chat/records.svg'
import iconRetry from '@/assets/icons/chat/retry.svg'
import BotMessage, { BotBubble, UserBubble } from '@/components/chat/BotMessage'
import ChatActionButton from '@/components/chat/ChatActionButton'
import ChatHeader from '@/components/chat/ChatHeader'
import ChatInput from '@/components/chat/ChatInput'
import ChatIntro from '@/components/chat/ChatIntro'
import ConsentSheet from '@/components/chat/ConsentSheet'
import ContactCard from '@/components/chat/ContactCard'
import DraftCard from '@/components/chat/DraftCard'
import DraftEditSheet from '@/components/chat/DraftEditSheet'
import InfoAnswer from '@/components/chat/InfoAnswer'
import RecordsCard from '@/components/chat/RecordsCard'
import RiskCard from '@/components/chat/RiskCard'
import ThinkingBubble from '@/components/chat/ThinkingBubble'
import Toast from '@/components/common/Toast'
import ContactMemoSheet from '@/components/my/ContactMemoSheet'
import { MEMO_SAVE_FAILED } from '@/constants/criteria'
import { ROUTES } from '@/constants/routes'
import { useCriteria } from '@/hooks/useCriteria'
import { saveChatConsents, syncAiConsents, useAiStore } from '@/stores/useAiStore'
import {
  loadOlderChatMessages,
  rateChatAnswer,
  syncChatMessages,
  startAsking,
  finishAsking,
  isAsking,
  queueQuestion,
  useChatStore,
} from '@/stores/useChatStore'
import { saveContactMemo, useProfileStore } from '@/stores/useProfileStore'
import { saveQuestion } from '@/stores/useVisitStore'
import type { ChatMessage } from '@/types/chat'
import { DRAFT_INTRO, summarizeServerCard } from '@/utils/chat'

const newId = () => crypto.randomUUID()

// 서버 대화 번호(숫자). 기기에만 있는 말풍선은 uuid라 0
const serverNo = (id: string) => (/^\d+$/.test(id) ? Number(id) : 0)

// 지금 화면의 마지막 서버 답 번호. 묻기 전에 적어 두고 복구 때 이보다 새 답인지 봄
const lastServerBotNo = (messages: ChatMessage[]) =>
  Math.max(0, ...messages.filter((message) => message.from === 'bot').map((m) => serverNo(m.id)))

// 서버 대화를 먼저 보고, 묻기 전보다 새 답이 방금 질문 바로 뒤에 있을 때만 대화를 그걸로 맞춤
// 없으면 화면을 건드리지 않음(임시 질문 말풍선이 사라지지 않게)
async function recoverAnswer(question: string, botNoBefore: number) {
  try {
    const { messages } = await getChatMessages()
    const last = messages.at(-1)
    const prev = messages.at(-2)
    const found =
      last?.from === 'bot' &&
      serverNo(last.id) > botNoBefore &&
      prev?.from === 'user' &&
      prev.text === question
    if (found) await syncChatMessages()
    return found
  } catch {
    return false
  }
}

// Figma Q-01~Q-09 당당이에게 물어보기. 답의 종류 · 판단은 서버가 하고 화면은 그리기만
function ChatPage() {
  const navigate = useNavigate()
  const messages = useChatStore((state) => state.messages)
  const consent = useAiStore((state) => state.chat)
  const overseas = useAiStore((state) => state.overseas)
  const setConsent = useAiStore((state) => state.setConsent)
  const addMessage = useChatStore((state) => state.addMessage)
  const updateMessage = useChatStore((state) => state.updateMessage)
  const removeMessage = useChatStore((state) => state.removeMessage)
  const criteria = useCriteria()
  const contactMemo = useProfileStore((state) => state.contactMemo)

  // 기록 보기 · 해외로 보내기 중 아직 안 물어봤거나 문서가 바뀌어 다시 물어야 하면 동의부터
  const [consentSheet, setConsentSheet] = useState(
    consent === null || overseas === null || !!consent.reconsent || !!overseas.reconsent,
  )
  // 동의를 기다리는 질문과 막힌 이유(기록 보기 · 해외로 보내기)
  const [pendingQuestion, setPendingQuestion] = useState<{
    text: string
    reason: 'records' | 'overseas'
  } | null>(null)
  const thinking = useChatStore((state) => state.thinking)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [memoSheet, setMemoSheet] = useState(false)
  const [toast, setToast] = useState<{
    message: string
    action?: { label: string; onClick: () => void }
  } | null>(null)

  // 들어올 때 지난 대화를 받음. 받기 전엔 첫 화면(추천 질문)을 숨김
  const [loaded, setLoaded] = useState(false)
  // 이전 대화를 더 부를 커서. 더 없으면 null
  const [olderCursor, setOlderCursor] = useState<number | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)

  useEffect(() => {
    syncChatMessages()
      .then((page) => setOlderCursor(page.hasNext ? page.nextCursorId : null))
      // 못 받으면 지금 화면 그대로
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  const loadOlder = () => {
    if (olderCursor === null || loadingOlder) return
    setLoadingOlder(true)
    loadOlderChatMessages(olderCursor)
      .then((page) => setOlderCursor(page.hasNext ? page.nextCursorId : null))
      .catch(() => setToast({ message: '이전 대화를 불러오지 못했어요' }))
      .finally(() => setLoadingOlder(false))
  }

  // 새 말풍선이 입력 바 위로 보이게 맨 아래로. 이전 대화를 앞에 붙일 땐 그대로
  const lastId = messages.at(-1)?.id
  useEffect(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }, [lastId, thinking])

  // 서버에 묻고 답을 붙임. 서버에 안 남는 실패(403 · 429 · 연결)는 기기에만 안내
  // userId는 방금 보낸 말풍선. 없으면 이미 화면에 있는 질문을 다시 묻는 것
  // 묻기 시작했으면 true. 이미 기다리는 중이면 false(요청이 겹치지 않게)
  // requestId: 질문 번호. 새 질문은 새 번호, 다시 묻기는 같은 번호로 보내 AI를 두 번 부르지 않게
  const reply = (question: string, userId?: string, requestId: string = crypto.randomUUID()) => {
    if (!startAsking('답을 찾고 있어요')) return false
    // 같은 질문의 예전 답을 이번 답으로 착각하지 않게 묻기 전 마지막 서버 답 번호
    const botNoBefore = lastServerBotNo(useChatStore.getState().messages)
    askChat(question, requestId)
      .then((result) => {
        // 새로 보낸 말풍선은 서버 번호로 바꿈. 다시 묻기 · 동의 뒤 묻기는 앞 말풍선이 이미 있어 답만
        if (userId) {
          removeMessage(userId)
          addMessage(result.question)
        }
        addMessage(result.answer)
      })
      .catch(async (error: unknown) => {
        // 끊김 · 시간 초과면 서버엔 답이 저장됐을 수 있어 대화를 다시 받아 보고, 있으면 실패 대신 그 답을
        if (isRetryableError(error) && (await recoverAnswer(question, botNoBefore))) {
          if (userId) removeMessage(userId)
          return
        }
        const code = getErrorCode(error)
        if (code === 'AI_40301') {
          // 다른 기기에서 껐을 수 있어 서버 동의(날짜 포함)로 다시 맞춤
          syncAiConsents().catch(() => setConsent('overseas', false))
          addMessage({
            id: newId(),
            from: 'bot',
            kind: 'need-consent',
            question,
            reason: 'overseas',
          })
        } else if (code === 'AI_42901') {
          addMessage({ id: newId(), from: 'bot', kind: 'limit' })
        } else if (code === 'CHAT_40901') {
          // 앞 질문 답을 아직 만드는 중. 잠시 뒤 대화를 다시 받아 답이 있으면 붙임
          await new Promise((resolve) => setTimeout(resolve, 2000))
          if (await recoverAnswer(question, botNoBefore)) {
            if (userId) removeMessage(userId)
            return
          }
          addMessage({ id: newId(), from: 'bot', kind: 'fail', question, requestId })
        } else {
          addMessage({ id: newId(), from: 'bot', kind: 'fail', question, requestId })
        }
      })
      .finally(() => {
        // 기다리는 사이 동의하고 보낸 질문이 있으면 이어서
        const queued = finishAsking()
        if (queued) reply(queued)
      })
    return true
  }

  const ask = (text: string) => {
    // 답을 기다리는 동안엔 새 질문을 받지 않음(요청이 겹치지 않게)
    if (isAsking()) return
    const id = newId()
    addMessage({ id, from: 'user', text })
    reply(text, id)
  }

  // 커뮤니티 검색 등에서 질문을 들고 오면 한 번만 바로 물어봄
  const location = useLocation()
  const initialAsk = (location.state as { ask?: string } | null)?.ask
  const askedRef = useRef(false)
  useEffect(() => {
    // 다른 답을 기다리는 중이면 끝날 때까지 들고 있다가 물음(버리지 않게)
    if (!initialAsk || askedRef.current || thinking) return
    askedRef.current = true
    navigate(location.pathname, { replace: true, state: null })
    // 주소의 state를 비우면 effect가 다시 돌아도 askedRef로 한 번만 물어봄
    window.setTimeout(() => ask(initialAsk))
    // 들어올 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAsk, thinking])

  const addDraft = (id: string, text: string) => {
    // 서버 「물어볼 말 정리」 답이면 답 번호를 같이 보내 당당이 질문으로 남김
    const draft = messages.find((message) => message.id === id)
    const chatMessageId = draft && 'chatMessageId' in draft ? draft.chatMessageId : undefined
    updateMessage(id, { text, added: true })
    // 서버에 못 남기면 추가 전으로 되돌림
    saveQuestion(text, { chatMessageId }).catch(() => {
      updateMessage(id, { added: false })
      setToast({ message: '물어볼 것을 저장하지 못했어요. 잠시 후 다시 시도해 주세요' })
    })
    setToast({
      message: '물어볼 것에 추가했어요',
      action: { label: '진료 탭에서 보기', onClick: () => navigate(ROUTES.VISIT) },
    })
  }

  // 답 대신 내가 물어볼 말로 직접 정리
  const addDraftMessage = (question: string) =>
    addMessage({
      id: newId(),
      from: 'bot',
      kind: 'draft',
      intro: DRAFT_INTRO,
      text: question,
      added: false,
    })

  const closeToast = useCallback(() => setToast(null), [])
  const closeConsent = useCallback(() => {
    setConsentSheet(false)
    setPendingQuestion(null)
  }, [])

  // 기록 보기는 고른 대로, 해외로 보내기는 필수라 늘 동의
  // 기다리던 질문은 막힌 이유가 풀렸을 때만 다시 물음. 기록 질문인데 기록 보기를 안 고르면 또 막혀 횟수만 씀
  const chooseConsent = (records: boolean) => {
    const pending = pendingQuestion
    setConsentSheet(false)
    setPendingQuestion(null)
    saveChatConsents({ records, overseas: true })
      .then(() => {
        if (!pending || (!records && pending.reason !== 'overseas')) return
        // 다른 답을 기다리는 중이면 끝난 뒤 보냄(버리지 않게)
        if (!reply(pending.text)) queueQuestion(pending.text)
      })
      .catch(() => setToast({ message: '동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요' }))
  }

  // 답할 수 없는 이유(서버 reason)에 맞는 버튼. 잡담 · 무례 · 주제 밖 · 당당이 소개는 버튼 없이 답만
  const renderUnknownAction = (message: Extract<ChatMessage, { kind: 'unknown' }>) => {
    switch (message.reason) {
      case 'CHITCHAT':
      case 'RUDE':
      case 'OFF_TOPIC':
      case 'ABOUT':
        return null
      case 'NO_CONSENT':
        return (
          <ChatActionButton
            primary
            disabled={!!thinking}
            onClick={() => {
              setPendingQuestion({ text: message.question, reason: 'records' })
              setConsentSheet(true)
            }}
          >
            기록 보여 주기
          </ChatActionButton>
        )
      case 'DISTRESS':
        return (
          <ChatActionButton icon={iconPhone} href="tel:15770199">
            1577-0199 정신건강 상담에 전화
          </ChatActionButton>
        )
      case 'APP_HELP':
        return (
          <ChatActionButton onClick={() => navigate(ROUTES.MY_CONTACT)}>문의하기</ChatActionButton>
        )
      // 판단 요청 · 근거 없음 · 예전 대화는 병원에 물어볼 말로
      default:
        return (
          <ChatActionButton primary onClick={() => addDraftMessage(message.question)}>
            물어볼 말로 정리하기
          </ChatActionButton>
        )
    }
  }

  const renderMessage = (message: ChatMessage) => {
    if (message.from === 'user') return <UserBubble key={message.id} text={message.text} />

    switch (message.kind) {
      case 'records': {
        const summary = summarizeServerCard(message.card, criteria)
        return (
          <BotMessage key={message.id}>
            {summary.measured === 0 ? (
              <>
                <BotBubble>
                  {summary.range} {summary.label} 기록이 없어요. 기록 화면에서 다른 날을 볼 수
                  있어요.
                </BotBubble>
                <ChatActionButton icon={iconRecords} onClick={() => navigate(ROUTES.RECORDS)}>
                  기록 보기
                </ChatActionButton>
              </>
            ) : (
              <>
                <BotBubble>{message.text}</BotBubble>
                <RecordsCard summary={summary} />
                <BotBubble>
                  이 기록이 괜찮은지는 제가 말씀드릴 수 없어요. 진료 때 물어볼 말로 정리해 드릴까요?
                </BotBubble>
                <div className="flex gap-2">
                  <ChatActionButton
                    primary
                    disabled={!!thinking}
                    onClick={() => ask('물어볼 말로 정리해 줘')}
                  >
                    물어볼 말로 정리하기
                  </ChatActionButton>
                  <ChatActionButton onClick={() => navigate(ROUTES.RECORDS)}>
                    기록 자세히 보기
                  </ChatActionButton>
                </div>
              </>
            )}
          </BotMessage>
        )
      }
      case 'draft':
        return (
          <BotMessage key={message.id} avatar={message.added ? 'done' : 'agent'}>
            <BotBubble>{message.intro}</BotBubble>
            <DraftCard
              text={message.text}
              added={message.added}
              onAdd={() => addDraft(message.id, message.text)}
              onEdit={() => setEditing({ id: message.id, text: message.text })}
            />
            <ContactCard memo={contactMemo} onWriteMemo={() => setMemoSheet(true)} />
          </BotMessage>
        )
      case 'info': {
        return (
          <BotMessage key={message.id}>
            <InfoAnswer
              text={message.text}
              sources={message.sources}
              feedback={message.feedback}
              onFeedback={(feedback) =>
                rateChatAnswer(message.id, feedback).catch(() =>
                  setToast({ message: '의견을 보내지 못했어요. 잠시 후 다시 시도해 주세요' }),
                )
              }
            />
          </BotMessage>
        )
      }
      case 'risk':
        return (
          <div key={message.id} className="flex flex-col gap-2.5">
            <RiskCard
              text={message.text}
              actions={message.actions}
              dose={message.dose}
              risk={message.risk}
            />
            {/* 약 용량은 진료 때 잊지 않게 물어볼 말로 */}
            {message.dose && (
              <ChatActionButton primary onClick={() => addDraftMessage(message.question)}>
                물어볼 말로 정리하기
              </ChatActionButton>
            )}
          </div>
        )
      case 'unknown':
        return (
          <BotMessage key={message.id}>
            <BotBubble>{message.text}</BotBubble>
            {renderUnknownAction(message)}
          </BotMessage>
        )
      case 'fail':
        return (
          <BotMessage key={message.id} avatar="sorry">
            <BotBubble>
              지금은 답을 만들 수 없어요. 잠시 뒤에 다시 물어봐 주세요. 기록은 기록 화면에서 바로 볼
              수 있어요.
            </BotBubble>
            <div className="flex gap-2">
              {/* 이전 대화 장 경계에서 앞 질문을 모르면 다시 묻기 숨김 */}
              {message.question && (
                <ChatActionButton
                  icon={iconRetry}
                  disabled={!!thinking}
                  onClick={() => {
                    // 실제로 다시 묻기 시작했을 때만 실패 말풍선을 지움. 같은 번호로 보내 AI 두 번 호출 막음
                    if (reply(message.question, undefined, message.requestId)) {
                      removeMessage(message.id)
                    }
                  }}
                >
                  다시 물어보기
                </ChatActionButton>
              )}
              <ChatActionButton icon={iconRecords} onClick={() => navigate(ROUTES.RECORDS)}>
                기록 보기
              </ChatActionButton>
            </div>
          </BotMessage>
        )
      case 'need-consent':
        return (
          <BotMessage key={message.id}>
            <BotBubble>
              {message.reason === 'records'
                ? '기록을 보려면 먼저 동의가 필요해요. 동의하지 않으면 일반 질문에만 답할 수 있어요.'
                : 'AI가 답하려면 해외 AI 서비스 이용(국외 이전) 동의가 필요해요.'}
            </BotBubble>
            <ChatActionButton
              primary
              disabled={!!thinking}
              onClick={() => {
                setPendingQuestion({ text: message.question, reason: message.reason })
                setConsentSheet(true)
              }}
            >
              {message.reason === 'records' ? '기록 보여 주기' : '동의하고 물어보기'}
            </ChatActionButton>
          </BotMessage>
        )
      case 'limit':
        return (
          <BotMessage key={message.id} avatar="sorry">
            <BotBubble>
              오늘은 질문을 모두 쓰셨어요. 내일 다시 물어봐 주세요. 기록은 기록 화면에서 바로 볼 수
              있어요.
            </BotBubble>
            <ChatActionButton icon={iconRecords} onClick={() => navigate(ROUTES.RECORDS)}>
              기록 보기
            </ChatActionButton>
          </BotMessage>
        )
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white break-keep">
      <ChatHeader
        onBack={() => navigate(-1)}
        // 기다리는 동안엔 동의 시트를 열지 않음(동의 뒤 질문이 겹치지 않게)
        onHelp={() => {
          if (!thinking) setConsentSheet(true)
        }}
      />
      <div className="flex flex-1 flex-col gap-4 p-5">
        {olderCursor !== null && (
          <button
            type="button"
            disabled={loadingOlder}
            className="text-grey-600 self-center text-sm leading-normal underline"
            onClick={loadOlder}
          >
            {loadingOlder ? '불러오는 중…' : '이전 대화 더 보기'}
          </button>
        )}
        {loaded && messages.length === 0 && (
          <ChatIntro
            onAsk={ask}
            recordsDeclined={consent !== null && !consent.agreed && !consent.reconsent}
            hideSuggestions={overseas !== null && !overseas.agreed && !overseas.reconsent}
            onOpenSettings={() => navigate(ROUTES.MY_AI)}
          />
        )}
        {messages.map(renderMessage)}
        {thinking && <ThinkingBubble label={thinking} />}
      </div>
      <ChatInput disabled={!!thinking} onSend={ask} />

      {consentSheet && (
        <ConsentSheet
          // 「기록 보여 주기」로 열었으면 직접 고른 것, 아니면 지금 동의(처음이면 해제)
          initialRecords={pendingQuestion?.reason === 'records' || (consent?.agreed ?? false)}
          onSubmit={chooseConsent}
          onClose={closeConsent}
        />
      )}
      {editing && (
        <DraftEditSheet
          initialText={editing.text}
          onSave={(text) => {
            addDraft(editing.id, text)
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {memoSheet && (
        <ContactMemoSheet
          initialMemo={contactMemo}
          onSave={(memo) => {
            setMemoSheet(false)
            saveContactMemo(memo)
              .then(() => setToast({ message: '연락 기준 메모를 저장했어요' }))
              .catch(() => setToast({ message: MEMO_SAVE_FAILED }))
          }}
          onClose={() => setMemoSheet(false)}
        />
      )}
      {toast && <Toast message={toast.message} action={toast.action} onClose={closeToast} />}
    </main>
  )
}

export default ChatPage
