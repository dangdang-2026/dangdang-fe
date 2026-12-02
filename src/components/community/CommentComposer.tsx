import { useState } from 'react'
import iconClose from '@/assets/icons/close.svg'

const COMMENT_MAX_LENGTH = 300

type CommentComposerProps = {
  // 예: 익명 산모님께 답글. 없으면 글에 댓글
  replyTo: string | null
  nickname: string
  // 내 글에 남기면 ‘글쓴이’로 보임
  asAuthor?: boolean
  // 내 댓글 고치기면 그 본문으로 시작
  initialBody?: string
  // 서버에 남기는 동안 버튼을 잠금
  onSubmit: (body: string) => Promise<void>
  onClose: () => void
}

// Figma U-18 댓글 쓰는 중. 하단 바 자리에 고정
function CommentComposer({
  replyTo,
  nickname,
  asAuthor = false,
  initialBody,
  onSubmit,
  onClose,
}: CommentComposerProps) {
  const editing = initialBody !== undefined
  const [body, setBody] = useState(initialBody ?? '')
  const [sending, setSending] = useState(false)
  const trimmed = body.trim()

  const submit = () => {
    if (sending) return
    setSending(true)
    void onSubmit(trimmed).finally(() => setSending(false))
  }

  return (
    <div className="border-grey-100 fixed bottom-0 left-1/2 z-40 w-full max-w-107.5 -translate-x-1/2 border-t bg-white px-4 pt-2.5 pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between pb-2">
        <p className="text-grey-500 text-xs leading-snug">
          {editing
            ? '댓글 고치기'
            : `${replyTo ? `${replyTo}님께 답글` : '댓글'} · ${asAuthor ? '내 글이라 ‘글쓴이’' : nickname}로 남겨요`}
        </p>
        <button type="button" aria-label="댓글 쓰기 닫기" onClick={onClose}>
          <img src={iconClose} alt="" width={16} height={16} />
        </button>
      </div>
      <div className="border-grey-200 focus-within:border-primary flex items-center gap-2 rounded-2xl border-2 py-2 pr-2 pl-4">
        <textarea
          // 열리면 바로 쓰기
          autoFocus
          value={body}
          rows={2}
          maxLength={COMMENT_MAX_LENGTH}
          aria-label={replyTo ? '답글' : '댓글'}
          placeholder="따뜻한 한마디를 남겨 주세요"
          className="text-input text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 resize-none py-1 outline-none"
          onChange={(event) => setBody(event.target.value)}
        />
        <button
          type="button"
          disabled={!trimmed || sending || (editing && trimmed === initialBody.trim())}
          className="bg-primary text-grey-900 disabled:bg-grey-100 disabled:text-grey-400 shrink-0 rounded-full px-3.5 py-2 text-sm leading-snug font-bold"
          onClick={submit}
        >
          {editing ? '저장' : '등록'}
        </button>
      </div>
    </div>
  )
}

export default CommentComposer
