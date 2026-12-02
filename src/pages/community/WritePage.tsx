import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { getErrorCode } from '@/api/axios'
import { hasCommunityAiCheck, saveCommunityAiCheck } from '@/api/consent'
import { createPost, getPost, getPostDraft, precheckPost, updatePost } from '@/api/posts'
import iconCaret from '@/assets/icons/community/caret.svg'
import iconCheckCircle from '@/assets/icons/community/check-circle.svg'
import iconPhoto from '@/assets/icons/community/photo.svg'
import iconVoteActive from '@/assets/icons/community/vote-active.svg'
import iconVote from '@/assets/icons/community/vote.svg'
import BottomSheet from '@/components/common/BottomSheet'
import ConfirmDialog from '@/components/common/ConfirmDialog'
import Toast from '@/components/common/Toast'
import AppealSheet from '@/components/community/AppealSheet'
import CommunityAiCheckSheet from '@/components/community/CommunityAiCheckSheet'
import PhoneWarningSheet from '@/components/community/PhoneWarningSheet'
import PollEditor from '@/components/community/PollEditor'
import PostWarningSheet from '@/components/community/PostWarningSheet'
import RestrictedSheet from '@/components/community/RestrictedSheet'
import {
  ANONYMOUS_NICKNAME,
  BOARD_LABEL,
  BOARD_TABS,
  MY_AUTHOR_ID,
  POLL_MIN_OPTIONS,
} from '@/constants/community'
import { ROUTES, communityPostPath } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useMyAuthor } from '@/hooks/useMyAuthor'
import {
  dropPostDraft,
  isRestricted,
  keepPostDraft,
  syncRestriction,
  useCommunityStore,
} from '@/stores/useCommunityStore'
import type { BoardKey, Post, PostDraft } from '@/types/community'
import { checkPost, findPhoneNumber, type PostWarning } from '@/utils/postCheck'

const COMING_SOON = '다음 업데이트에서 열려요'

// 경고를 보고도 올린 글은 서버가 운영자 확인함에 넣음(Figma U-15b)
const POSTED_DESPITE_TOAST: Record<PostWarning['kind'], string> = {
  dose: '글을 올렸어요. 약·용량 이야기가 있어 검토 중일 수 있어요.',
  urgent: '글을 올렸어요. 걱정되는 내용이 있어 운영자가 먼저 살펴볼 수 있어요.',
  hypo: '글을 올렸어요. 걱정되는 내용이 있어 운영자가 먼저 살펴볼 수 있어요.',
}
const TITLE_MAX_LENGTH = 40
const BODY_MAX_LENGTH = 2000

const BODY_PLACEHOLDER = [
  '진단·처방, 약 이름·용량, 혈당 수치 비교, 광고·판매 글은 가려지거나 커뮤니티 활동이 제한될 수 있어요.',
  '같은 길을 걷는 산모끼리, 서로 존중하는 따뜻한 당당 커뮤니티를 함께 만들어 가요.',
].join('\n\n')

// 새 글은 쓰기 게시판만. 자유 · 질문엔 새 글 안 받음(옛 글 수정은 그대로 둠)
const isWritableBoard = (value: string | null): value is BoardKey =>
  BOARD_TABS.includes(value as BoardKey)

// ?edit=글id면 고칠 글을 서버에서 받아 채움. 목록 캐시엔 본문 앞부분만 있고, 새로고침하면 없을 수 있어서
function WritePage() {
  const [params] = useSearchParams()
  const editId = params.get('edit')
  const goBack = useGoBack(ROUTES.COMMUNITY)
  const [loaded, setLoaded] = useState<{ id: string; post: Post | null } | null>(null)
  const [loadTry, setLoadTry] = useState(0)

  useEffect(() => {
    if (!editId) return
    let stale = false
    getPost(editId)
      .then((post) => {
        if (!stale) setLoaded({ id: editId, post })
      })
      .catch(() => {
        if (!stale) setLoaded({ id: editId, post: null })
      })
    return () => {
      stale = true
    }
  }, [editId, loadTry])

  if (!editId) return <WriteForm />
  const current = loaded?.id === editId ? loaded : null
  // 내 글이 아니거나 가려진 글은 고칠 수 없음(가려진 글은 제목 · 본문이 비어 옴)
  const post = current?.post ?? null
  if (post && !post.hidden && post.author.id === MY_AUTHOR_ID) {
    return <WriteForm key={editId} editing={post} />
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col items-center justify-center gap-4 bg-white px-5">
      <p className="text-t6 text-grey-700">
        {post
          ? '고칠 수 없는 글이에요'
          : current
            ? '고칠 글을 불러오지 못했어요'
            : '고칠 글을 불러오는 중이에요'}
      </p>
      {current && (
        <div className="flex gap-2">
          <button
            type="button"
            className="text-t7 border-grey-200 text-grey-700 rounded-full border px-4 py-2 font-medium"
            onClick={goBack}
          >
            돌아가기
          </button>
          {/* 고칠 수 없는 글이면 다시 불러오기 없이 돌아가기만 */}
          {!post && (
            <button
              type="button"
              className="text-t7 bg-grey-900 rounded-full px-4 py-2 font-medium text-white"
              onClick={() => {
                setLoaded(null)
                setLoadTry((count) => count + 1)
              }}
            >
              다시 불러오기
            </button>
          )}
        </div>
      )}
    </main>
  )
}

// Figma U-03 글쓰기 · U-16 쓰다가 나가기 · U-17 이용 제한 중. editing이 있으면 고치기
function WriteForm({ editing }: { editing?: Post }) {
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.COMMUNITY)
  const [params] = useSearchParams()
  const me = useMyAuthor()
  const savedDraft = useCommunityStore((state) => state.draft)
  const restriction = useCommunityStore((state) => state.restriction)
  const cachePosts = useCommunityStore((state) => state.cachePosts)
  const clearDraft = useCommunityStore((state) => state.clearDraft)
  const nickname = useCommunityStore((state) => state.nickname)
  const aiCheckAsked = useCommunityStore((state) => state.aiCheckAsked)
  const [aiCheckOpen, setAiCheckOpen] = useState(false)
  const [aiCheckSaving, setAiCheckSaving] = useState(false)
  const [aiCheckError, setAiCheckError] = useState<string | null>(null)

  // 고치기 > 임시 저장 > 게시판 쿼리 순으로 처음 값
  const [draft, setDraft] = useState<PostDraft>(() => {
    if (editing) {
      const { board, title, body } = editing
      // 투표는 올린 뒤 고칠 수 없어 비워 둠
      const anonymous = editing.author.nickname === ANONYMOUS_NICKNAME
      return { board, title, body, anonymous, poll: null }
    }
    if (savedDraft) {
      const board = isWritableBoard(savedDraft.board) ? savedDraft.board : null
      return { ...savedDraft, board, poll: savedDraft.poll ?? null }
    }
    const board = params.get('board')
    return {
      board: isWritableBoard(board) ? board : null,
      title: '',
      body: '',
      anonymous: false,
      poll: null,
    }
  })
  const [boardOpen, setBoardOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const [warning, setWarning] = useState<PostWarning | null>(null)
  // 글에 든 전화번호. 올리기 전 한 번 묻기
  const [phone, setPhone] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [restrictedOpen, setRestrictedOpen] = useState(() => isRestricted(restriction))
  const [toast, setToast] = useState<string | null>(() =>
    !editing && savedDraft ? '임시 저장한 글을 불러왔어요' : null,
  )
  const closeToast = useCallback(() => setToast(null), [])
  const closeBoard = useCallback(() => setBoardOpen(false), [])
  const closeLeaving = useCallback(() => setLeaving(false), [])
  const closeRestricted = useCallback(() => {
    setRestrictedOpen(false)
    goBack()
  }, [goBack])
  // 이의 신청을 닫거나 마치면 제한 시트로 돌아옴(글은 여전히 못 씀)
  const [appealOpen, setAppealOpen] = useState(false)
  const closeAppeal = useCallback(() => {
    setAppealOpen(false)
    setRestrictedOpen(true)
  }, [])

  // 프로필은 있는데 커뮤니티 AI 확인을 안 했으면 이번 글쓰기 때 한 번만 물음
  useEffect(() => {
    if (!nickname || aiCheckAsked) return
    let stale = false
    hasCommunityAiCheck()
      .then((checked) => {
        if (stale) return
        // 이미 확인했으면 다시 안 물음. 아니면 시트가 실제로 보일 때 물어본 걸로
        if (checked) useCommunityStore.getState().markAiCheckAsked()
        else setAiCheckOpen(true)
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [nickname, aiCheckAsked])

  // 이용 제한 · 이의 신청 시트가 닫혀 확인 시트가 보일 때만 물어본 걸로 남김
  const aiCheckVisible = aiCheckOpen && !restrictedOpen && !appealOpen
  useEffect(() => {
    if (aiCheckVisible) useCommunityStore.getState().markAiCheckAsked()
  }, [aiCheckVisible])

  const confirmAiCheck = () => {
    setAiCheckSaving(true)
    setAiCheckError(null)
    saveCommunityAiCheck()
      .then(() => setAiCheckOpen(false))
      .catch(() => setAiCheckError('확인을 저장하지 못했어요. 닫아도 글은 그대로 쓸 수 있어요'))
      .finally(() => setAiCheckSaving(false))
  }

  // 들어올 때 서버 이용 제한을 다시 확인. 제한 중이면 시트
  useEffect(() => {
    let stale = false
    syncRestriction()
      .then((next) => {
        // 기기 값으로 띄웠는데 풀렸으면 닫음
        if (!stale) setRestrictedOpen(isRestricted(next))
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [])

  // 기기에 임시 글이 없으면 서버 임시 글(다른 기기에서 저장)을 불러옴. 그사이 쓰기 시작했으면 덮지 않음
  const typedRef = useRef(false)
  const loadServerDraft = !editing && !savedDraft
  useEffect(() => {
    if (!loadServerDraft) return
    let stale = false
    getPostDraft()
      .then((server) => {
        if (stale || !server || typedRef.current) return
        setDraft({ ...server, board: isWritableBoard(server.board) ? server.board : null })
        setToast('임시 저장한 글을 불러왔어요')
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [loadServerDraft])

  // 닉네임은 커뮤니티 첫 화면에서 정함
  if (!me) return <Navigate to={ROUTES.COMMUNITY} replace />

  const title = draft.title.trim()
  const body = draft.body.trim()
  const pollOptions = draft.poll?.map((option) => option.trim()).filter(Boolean) ?? []
  // 투표를 넣었으면 항목 2개 이상
  const pollReady = !draft.poll || pollOptions.length >= POLL_MIN_OPTIONS
  const canSubmit = !!draft.board && !!title && !!body && pollReady
  const dirty = editing
    ? title !== editing.title || body !== editing.body || draft.board !== editing.board
    : !!title || !!body || pollOptions.length > 0
  // 새 글은 쓰기 게시판만. 옛 자유 · 질문 글을 고칠 땐 현재 게시판도 다시 고를 수 있게 넣음
  const boardOptions =
    editing && !BOARD_TABS.includes(editing.board) ? [...BOARD_TABS, editing.board] : BOARD_TABS

  const update = (changes: Partial<PostDraft>) => {
    typedRef.current = true
    setDraft((prev) => ({ ...prev, ...changes }))
  }

  const cancel = () => {
    if (dirty) setLeaving(true)
    else goBack()
  }

  // 서버에 올린 뒤 기기 글로 맞춤. 실패하면 쓰던 글은 그대로 두고 안내
  // posted: 올리기 전 확인 안내를 보고도 그대로 올린 경고. 올린 뒤 글 보기에서 검토 안내
  const publish = async (posted?: PostWarning) => {
    if (!draft.board || !canSubmit || saving) return
    setSaving(true)
    try {
      if (editing) {
        cachePosts([await updatePost(editing.id, { board: draft.board, title, body })], true)
        // 경고를 보고도 고쳤으면 글 보기에서 검토 안내, 아니면 돌아가면 고친 글이 보임
        if (posted) {
          navigate(communityPostPath(editing.id), {
            replace: true,
            state: { toast: POSTED_DESPITE_TOAST[posted.kind].replace('올렸어요', '고쳤어요') },
          })
        } else goBack()
        return
      }
      const post = await createPost({
        board: draft.board,
        title,
        body,
        anonymous: draft.anonymous,
        poll: draft.poll ? pollOptions : undefined,
      })
      cachePosts([post], true)
      clearDraft()
      navigate(communityPostPath(post.id), {
        replace: true,
        state: posted ? { toast: POSTED_DESPITE_TOAST[posted.kind] } : undefined,
      })
    } catch (error) {
      setSaving(false)
      const code = getErrorCode(error)
      // 그사이 이용 제한이 걸렸으면 서버 기한 · 사유를 받아 시트로
      if (code === 'COMMUNITY_40301') {
        void syncRestriction()
          .catch(() => null)
          .finally(() => setRestrictedOpen(true))
      } else if (code === 'POST_40401') setToast('이미 지워진 글이에요')
      else setToast('글을 올리지 못했어요. 잠시 후 다시 시도해 주세요')
    }
  }

  // 위급한 말·약 용량이 있으면 올리기 전에 한 번 더 확인
  // 서버 AI가 확인하고, 꺼져 있거나 못 닿으면 앱 안 낱말 규칙으로
  // 전화번호가 있으면 먼저 묻고, 그대로 올리면 이어서 확인
  const submit = async (phoneChecked = false) => {
    if (saving) return
    const found = phoneChecked ? null : findPhoneNumber(`${title}\n${body}`)
    if (found) return setPhone(found)
    setSaving(true)
    const checked = await precheckPost(title, body).catch(() => undefined)
    setSaving(false)
    const warning = checked === undefined ? checkPost(`${title}\n${body}`) : checked
    if (warning) setWarning(warning)
    else void publish()
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-107.5 flex-col bg-white pt-1.5 pb-18">
      <header className="border-grey-100 flex h-14 items-center justify-between border-b pr-4 pl-5">
        <button type="button" className="text-body-2 text-grey-600" onClick={cancel}>
          취소
        </button>
        <button
          type="button"
          className="text-subtitle-1 text-grey-900 flex items-center gap-0.5 tracking-normal"
          onClick={() => setBoardOpen(true)}
        >
          {draft.board ? BOARD_LABEL[draft.board] : '게시판 선택'}
          <img src={iconCaret} alt="" width={18} height={18} />
        </button>
        <button
          type="button"
          disabled={!canSubmit || saving}
          className="bg-primary text-grey-900 disabled:bg-grey-100 disabled:text-grey-400 rounded-full px-3.5 py-1.5 text-sm leading-snug font-bold"
          onClick={() => void submit()}
        >
          {editing ? '저장' : '등록'}
        </button>
      </header>
      {/* 글은 다 썼는데 게시판만 안 골랐으면 등록이 꺼진 이유 */}
      {!draft.board && !!title && !!body && (
        <p className="bg-grey-50 text-t7 text-grey-600 px-5 py-2">
          게시판을 고르면 등록할 수 있어요
        </p>
      )}

      <label className="border-grey-100 flex items-center gap-3 border-b px-5 py-4.5 text-base leading-snug">
        <span className="text-grey-900 shrink-0 font-bold">
          제목<span className="ml-0.5 text-red-500">*</span>
        </span>
        <input
          value={draft.title}
          maxLength={TITLE_MAX_LENGTH}
          placeholder="제목을 입력해 주세요"
          className="text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 outline-none"
          onChange={(event) => update({ title: event.target.value })}
        />
      </label>

      <div className="flex flex-1 flex-col gap-5 p-5">
        <textarea
          value={draft.body}
          maxLength={BODY_MAX_LENGTH}
          aria-label="본문"
          placeholder={BODY_PLACEHOLDER}
          // 비어 있으면 안내 글 높이만큼만, 투표가 있으면 투표가 바로 아래 오게
          className={`text-input text-grey-900 placeholder:text-grey-400 resize-none leading-relaxed outline-none ${
            draft.body ? (draft.poll ? 'min-h-24' : 'min-h-60 flex-1') : 'h-34'
          }`}
          onChange={(event) => update({ body: event.target.value })}
        />
        {!draft.body && (
          <button
            type="button"
            className="text-grey-600 self-start text-sm font-medium underline"
            onClick={() => navigate(ROUTES.COMMUNITY_POLICY)}
          >
            커뮤니티 운영정책 보기 ›
          </button>
        )}
        {draft.poll && (
          <>
            <PollEditor
              options={draft.poll}
              onChange={(poll) => update({ poll })}
              onRemove={() => update({ poll: null })}
            />
            <p className="text-t7 text-grey-500">
              · 글을 올린 뒤에는 투표를 고칠 수 없어요. 항목은 최대 5개예요.
            </p>
          </>
        )}
      </div>

      <div className="border-grey-100 fixed bottom-0 left-1/2 flex h-18 w-full max-w-107.5 -translate-x-1/2 items-center justify-between border-t bg-white px-5 pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
        {editing ? (
          <span />
        ) : (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              role="checkbox"
              aria-checked={draft.anonymous}
              className="text-grey-700 flex items-center gap-1.5 text-sm leading-snug font-medium"
              onClick={() => update({ anonymous: !draft.anonymous })}
            >
              <img
                src={iconCheckCircle}
                alt=""
                width={20}
                height={20}
                className={draft.anonymous ? '' : 'opacity-30 grayscale'}
              />
              익명으로 올리기
            </button>
            <span className="text-t7 text-grey-500">익명으로 올리면 주수도 숨겨져요</span>
          </div>
        )}
        {/* 사진은 다음 이슈. 투표는 고치기에서 못 넣음 */}
        <div className="flex items-center gap-5">
          <button type="button" aria-label="사진 넣기" onClick={() => setToast(COMING_SOON)}>
            <img src={iconPhoto} alt="" width={26} height={26} />
          </button>
          {!editing && (
            <button
              type="button"
              aria-label="투표 만들기"
              aria-pressed={!!draft.poll}
              onClick={() => update({ poll: draft.poll ? null : ['', ''] })}
            >
              <img src={draft.poll ? iconVoteActive : iconVote} alt="" width={26} height={26} />
            </button>
          )}
        </div>
      </div>

      {boardOpen && (
        <BottomSheet label="게시판 선택" onClose={closeBoard}>
          <h2 className="text-t4 text-grey-900">어느 게시판에 올릴까요?</h2>
          <ul className="grid grid-cols-2 gap-2">
            {boardOptions.map((board) => (
              <li key={board}>
                <button
                  type="button"
                  aria-pressed={draft.board === board}
                  className={`w-full rounded-xl border-2 py-3 text-base leading-snug font-bold ${
                    draft.board === board
                      ? 'border-primary text-grey-900 bg-yellow-50'
                      : 'border-grey-100 text-grey-700'
                  }`}
                  onClick={() => {
                    update({ board })
                    setBoardOpen(false)
                  }}
                >
                  {BOARD_LABEL[board]}
                </button>
              </li>
            ))}
          </ul>
        </BottomSheet>
      )}

      {leaving &&
        (editing ? (
          <ConfirmDialog
            title="고친 내용을 버릴까요?"
            description="나가면 고친 내용은 저장되지 않아요."
            confirmLabel="나가기"
            cancel={{ label: '계속 고치기', onClick: closeLeaving }}
            onConfirm={goBack}
            onClose={closeLeaving}
          />
        ) : (
          <ConfirmDialog
            title="쓰던 글을 저장할까요?"
            description="임시 저장하면 다음에 글쓰기를 열 때 이어서 쓸 수 있어요."
            confirmLabel="임시 저장"
            cancel={{
              label: '저장 안 함',
              onClick: () => {
                dropPostDraft().catch(() => {})
                goBack()
              },
            }}
            link={{ label: '계속 쓰기', onClick: closeLeaving }}
            onConfirm={() => {
              // 기기엔 바로 남고 서버 저장은 뒤에서
              keepPostDraft(draft).catch(() => {})
              goBack()
            }}
            onClose={closeLeaving}
          />
        ))}

      {restrictedOpen && (
        <RestrictedSheet
          until={restriction?.until ? new Date(restriction.until) : null}
          reason={restriction?.reason ?? null}
          appealed={!!restriction?.appealed}
          onPolicy={() => navigate(ROUTES.COMMUNITY_POLICY)}
          onAppeal={() => {
            setRestrictedOpen(false)
            setAppealOpen(true)
          }}
          onClose={closeRestricted}
        />
      )}
      {appealOpen && (
        <AppealSheet
          onDone={(message, result) => {
            // 제한이 풀렸으면 그대로 글을 쓰게 시트만 닫음
            if (result === 'lifted') setAppealOpen(false)
            else closeAppeal()
            setToast(message)
          }}
          onClose={closeAppeal}
        />
      )}
      {/* 이용 제한 · 이의 신청 시트가 떠 있으면 닫힌 뒤에 */}
      {aiCheckVisible && (
        <CommunityAiCheckSheet
          saving={aiCheckSaving}
          error={aiCheckError}
          onConfirm={confirmAiCheck}
          onClose={() => setAiCheckOpen(false)}
        />
      )}
      {phone && (
        <PhoneWarningSheet
          phone={phone}
          onBack={() => setPhone(null)}
          onPostAnyway={() => {
            setPhone(null)
            void submit(true)
          }}
        />
      )}
      {warning && (
        <PostWarningSheet
          warning={warning}
          onBack={() => setWarning(null)}
          onPostAnyway={() => {
            const posted = warning
            setWarning(null)
            void publish(posted)
          }}
        />
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default WritePage
