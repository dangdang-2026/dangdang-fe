import { useCallback, useEffect, useState } from 'react'
import iconCommentChevron from '@/assets/icons/chevron-right.svg'
import { useLocation, useNavigate, useParams } from 'react-router'
import { getErrorCode } from '@/api/axios'
import { deletePost, getPost } from '@/api/posts'
import { hiddenReasonText } from '@/utils/community'
import { report } from '@/api/reports'
import iconBack from '@/assets/icons/back.svg'
import iconCommentBar from '@/assets/icons/community/comment-bar.svg'
import iconDots from '@/assets/icons/community/dots.svg'
import iconHeart from '@/assets/icons/community/heart.svg'
import iconHeartFill from '@/assets/icons/community/heart-fill.svg'
import iconHeartBar from '@/assets/icons/community/heart-bar.svg'
import iconHeartBarFill from '@/assets/icons/community/heart-bar-fill.svg'
import iconHiddenPost from '@/assets/icons/community/hidden-post.svg'
import iconPathChevron from '@/assets/icons/community/path-chevron.svg'
import iconSearchMd from '@/assets/icons/community/search-md.svg'
import iconShare from '@/assets/icons/community/share.svg'
import iconUp from '@/assets/icons/community/up.svg'
import ConfirmDialog from '@/components/common/ConfirmDialog'
import Toast from '@/components/common/Toast'
import AuthorBadge from '@/components/community/AuthorBadge'
import CommentComposer from '@/components/community/CommentComposer'
import CommentItem from '@/components/community/CommentItem'
import PollCard from '@/components/community/PollCard'
import PostMoreSheet from '@/components/community/PostMoreSheet'
import ReportSheet from '@/components/community/ReportSheet'
import CrisisReportedSheet from '@/components/community/CrisisReportedSheet'
import AppealSheet from '@/components/community/AppealSheet'
import RestrictedSheet from '@/components/community/RestrictedSheet'
import { BOARD_LABEL, MY_AUTHOR_ID } from '@/constants/community'
import { ROUTES } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useMyAuthor } from '@/hooks/useMyAuthor'
import { useNow } from '@/hooks/useNow'
import {
  blockOnServer,
  canBlock,
  isAnonymousAuthor,
  editComment,
  eraseComment,
  isRestricted,
  loadComments,
  syncRestriction,
  toggleLikeComment,
  toggleLikePost,
  useCommunityStore,
  voteOnPost,
  writeComment,
} from '@/stores/useCommunityStore'
import type { CommunityComment, Post } from '@/types/community'
import {
  authorAvatar,
  formatAuthorWeek,
  formatCount,
  formatRelativeTime,
  getBestComment,
} from '@/utils/community'

type LoadState = 'loading' | 'done' | 'gone' | 'error'

// 서버 글을 받아 기기 글로 맞춤. 서버가 조회수를 올림
function usePostDetail(id: string) {
  const cachePosts = useCommunityStore((state) => state.cachePosts)
  const [result, setResult] = useState<{ id: string; state: LoadState } | null>(null)
  const [retry, setRetry] = useState(0)
  // 댓글을 못 받은 글 id. 안내하고 다시 받기
  const [commentsFailed, setCommentsFailed] = useState<string | null>(null)
  const fetchComments = useCallback((postId: string) => {
    setCommentsFailed(null)
    loadComments(postId).catch(() => setCommentsFailed(postId))
  }, [])
  useEffect(() => {
    let stale = false
    getPost(id)
      .then((post) => {
        if (stale) return
        cachePosts([post], true)
        setResult({ id, state: 'done' })
        // 댓글은 따로 받음. 못 받으면 기기 댓글은 그대로 두고 안내
        if (!post.hidden) fetchComments(id)
      })
      .catch((error) => {
        if (stale) return
        setResult({ id, state: getErrorCode(error) === 'POST_40401' ? 'gone' : 'error' })
      })
    return () => {
      stale = true
    }
  }, [id, retry, cachePosts, fetchComments])
  const reload = useCallback(() => setRetry((count) => count + 1), [])
  return {
    state: result?.id === id ? result.state : 'loading',
    reload,
    commentsFailed: commentsFailed === id,
    reloadComments: () => fetchComments(id),
  }
}

// 원 댓글 시간순, 답글은 원 댓글 바로 아래
function orderComments(comments: CommunityComment[]) {
  const byTime = [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return byTime
    .filter((item) => !item.parentId)
    .flatMap((parent) => [parent, ...byTime.filter((item) => item.parentId === parent.id)])
}

// 댓글 쓰기 대상. parentId가 없으면 글에 댓글, editId가 있으면 내 댓글 고치기
type Composing = {
  parentId?: string
  replyTo: string | null
  editId?: string
  initialBody?: string
}

// 신고할 글 · 댓글과 그 글쓴이(신고 뒤 「이 사람 글 안 보기」)
type ReportTarget = { type: 'POST' | 'COMMENT'; id: string; author: Post['author'] }

// 더보기에서 띄우는 확인창
type Confirming = 'delete' | 'block'

// Figma U-02 글 보기 · U-02b 댓글 · U-18 댓글 쓰는 중 · U-31 내 댓글 삭제 확인
// U-10·U-11 더보기 · U-12·U-13 신고 · U-14 가려진 글 · U-19 글 삭제 · U-20 안 보기
function PostDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.COMMUNITY)
  const now = useNow()
  const me = useMyAuthor()
  const livePost = useCommunityStore((state) => state.posts.find((item) => item.id === id))
  // 익명 글을 안 보기로 해 목록에서 빠져도 나가는 동안은 그 글을 그대로 보여 줌
  const [leavingPost, setLeavingPost] = useState<Post | null>(null)
  const post = livePost ?? leavingPost ?? undefined
  const restriction = useCommunityStore((state) => state.restriction)
  const blockedAuthors = useCommunityStore((state) => state.blockedAuthors)
  const removePost = useCommunityStore((state) => state.removePost)
  const [moreOpen, setMoreOpen] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  // 다른 사람 댓글 더보기 · 안 보기로 할 댓글 글쓴이
  const [commentMore, setCommentMore] = useState<CommunityComment | null>(null)
  const [blockingAuthor, setBlockingAuthor] = useState<Post['author'] | null>(null)
  // 걱정되는 글 신고 완료 시트
  const [crisisReported, setCrisisReported] = useState(false)
  const [confirming, setConfirming] = useState<Confirming | null>(null)
  const [restrictedOpen, setRestrictedOpen] = useState(false)
  const [composing, setComposing] = useState<Composing | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // 글쓰기에서 경고를 보고도 올렸으면 검토 중일 수 있다는 안내(Figma U-15b)
  const location = useLocation()
  const postedToast = (location.state as { toast?: string } | null)?.toast
  // 문구와 버튼을 한 상태로. 다른 토스트로 바뀌면 버튼도 같이 사라지게
  const [toastState, setToastState] = useState<{
    message: string
    action?: { label: string; onClick: () => void }
  } | null>(postedToast ? { message: postedToast } : null)
  const setToast = useCallback(
    (message: string | null) => setToastState(message ? { message } : null),
    [],
  )
  const closeToast = useCallback(() => setToastState(null), [])
  // 한 번 보여 준 안내는 기록에서 지움. 새로고침 · 뒤로가기로 다시 오면 또 뜨지 않게
  useEffect(() => {
    if (postedToast) navigate(location.pathname, { replace: true, state: null })
  }, [postedToast, navigate, location.pathname])
  const closeComposer = useCallback(() => setComposing(null), [])
  const closeDelete = useCallback(() => setDeletingId(null), [])
  const closeRestricted = useCallback(() => setRestrictedOpen(false), [])
  const [appealOpen, setAppealOpen] = useState(false)
  // 이의 신청을 닫으면 글쓰기처럼 제한 시트로 돌아옴
  const closeAppeal = useCallback(() => {
    setAppealOpen(false)
    setRestrictedOpen(true)
  }, [])
  const closeMore = useCallback(() => setMoreOpen(false), [])
  const closeReport = useCallback(() => setReportTarget(null), [])
  const closeConfirming = useCallback(() => setConfirming(null), [])

  const detail = usePostDetail(id)
  const { commentsFailed, reloadComments } = detail

  // 처음 여는 글을 받는 중 · 없는 글 · 못 받음. 목록에서 본 글은 받는 동안 먼저 보여 줌
  if (!post || detail.state === 'gone') {
    const message =
      detail.state === 'gone'
        ? '지워졌거나 없는 글이에요'
        : detail.state === 'error'
          ? '글을 불러오지 못했어요. 잠시 후 다시 시도해 주세요'
          : '글을 불러오는 중이에요'
    return (
      <main className="pt-1.5">
        <header className="flex h-14 items-center px-4">
          <button type="button" aria-label="뒤로" onClick={goBack}>
            <img src={iconBack} alt="" width={24} height={24} />
          </button>
        </header>
        <p className="text-grey-500 px-5 py-20 text-center text-sm leading-normal">{message}</p>
        {detail.state === 'error' && (
          <div className="flex justify-center">
            <button
              type="button"
              className="text-t7 border-grey-200 text-grey-700 rounded-full border px-4 py-2 font-medium"
              onClick={detail.reload}
            >
              다시 불러오기
            </button>
          </div>
        )}
      </main>
    )
  }

  const liked = !!post.liked
  // 공감은 바로 보여 주고 서버에 못 남기면 되돌린 뒤 안내
  const likePost = () =>
    toggleLikePost(post.id).catch(() => setToast('공감하지 못했어요. 잠시 후 다시 시도해 주세요'))
  const likeComment = (commentId: string) =>
    toggleLikeComment(post.id, commentId).catch(() =>
      setToast('공감하지 못했어요. 잠시 후 다시 시도해 주세요'),
    )
  const best = getBestComment(post)
  const week = formatAuthorWeek(post.author)
  const mine = post.author.id === MY_AUTHOR_ID
  const blockedIds = new Set(blockedAuthors.map((author) => author.id))
  const comments = orderComments(post.comments.filter((item) => !blockedIds.has(item.author.id)))

  // 더보기 시트를 닫고 다음 단계로
  const fromMore = (next: () => void) => () => {
    setMoreOpen(false)
    next()
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setToast('링크를 복사했어요')
    } catch {
      setToast('링크를 복사하지 못했어요')
    }
  }

  // 닉네임을 정해야 댓글을 남길 수 있음
  const startComment = (target: Composing) => {
    if (!me) setToast('커뮤니티 첫 화면에서 닉네임을 먼저 정해 주세요')
    // 기기에 제한이 남아 있으면 서버에서 풀렸는지 다시 확인
    else if (isRestricted(restriction)) {
      syncRestriction().then(
        (next) => (isRestricted(next) ? setRestrictedOpen(true) : setComposing(target)),
        () => setRestrictedOpen(true),
      )
    } else setComposing(target)
  }

  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: post.title, url })
      else {
        await navigator.clipboard.writeText(url)
        setToast('링크를 복사했어요')
      }
    } catch {
      // 공유 창을 닫으면 아무것도 안 함
    }
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-107.5 bg-white pt-1.5 pb-24">
      <header className="status-bar-bleed sticky top-0 z-30 flex h-14 items-center justify-between bg-white px-4">
        <button type="button" aria-label="뒤로" onClick={goBack}>
          <img src={iconBack} alt="" width={24} height={24} />
        </button>
        <h1 className="text-subtitle-1 text-grey-900 tracking-normal">{BOARD_LABEL[post.board]}</h1>
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            aria-label="검색"
            onClick={() => navigate(ROUTES.COMMUNITY, { state: { focusSearch: true } })}
          >
            <img src={iconSearchMd} alt="" width={22} height={22} />
          </button>
          <button type="button" aria-label="더보기" onClick={() => setMoreOpen(true)}>
            <img src={iconDots} alt="" width={22} height={22} />
          </button>
        </div>
      </header>

      {post.hidden ? (
        <section className="flex flex-col items-center gap-2.5 px-6 pt-20 text-center">
          <img src={iconHiddenPost} alt="" width={40} height={40} />
          <h2 className="text-subtitle-1 text-grey-900 tracking-normal">
            운영정책에 따라 가려진 글이에요
          </h2>
          <p className="text-grey-600 text-sm leading-relaxed whitespace-pre-line">
            {hiddenReasonText(post.hiddenReason)}
          </p>
          <button
            type="button"
            className="text-grey-600 text-sm leading-snug font-medium underline"
            onClick={() => navigate(ROUTES.COMMUNITY_POLICY)}
          >
            운영정책 보기 ›
          </button>
        </section>
      ) : (
        <>
          <article className="flex flex-col gap-3.5 px-5 pt-3 pb-5">
            <p className="flex items-center gap-1.5 text-xs leading-snug">
              <span className="text-grey-800 rounded-md bg-yellow-50 px-2 py-0.5 font-bold">
                커뮤니티
              </span>
              <img src={iconPathChevron} alt="" width={14} height={14} />
              <span className="bg-grey-100 text-grey-700 rounded-md px-2 py-0.5 font-medium">
                {BOARD_LABEL[post.board]}
              </span>
            </p>
            <h2 className="text-t4 text-grey-900 leading-snug">{post.title}</h2>
            <div className="border-grey-100 flex items-center gap-2.5 border-b pb-3.5">
              <img src={authorAvatar(post.author.id)} alt="" width={40} height={40} />
              <div className="flex flex-col gap-0.5 leading-snug">
                <p className="flex items-center gap-1.5">
                  <span className="text-grey-800 text-sm font-medium">{post.author.nickname}</span>
                  {week && <AuthorBadge label={week} />}
                </p>
                <p className="text-grey-500 text-xs">
                  {formatRelativeTime(post.createdAt, now)} · 조회 {formatCount(post.views)}
                </p>
              </div>
            </div>
            <p className="text-grey-800 text-base leading-relaxed whitespace-pre-wrap">
              {post.body}
            </p>
            {/* Figma U-02c 진료 후기는 경험담 안내 */}
            {post.board === 'visit' && (
              <p className="bg-grey-50 text-t7 text-grey-600 rounded-xl px-4 py-3.5 leading-snug">
                경험담이에요. 내 치료는 주치의와 정해요.
              </p>
            )}
            {post.poll && (
              <PollCard
                options={post.poll}
                total={post.pollTotal}
                votedId={post.myVote ?? null}
                onVote={(optionId) =>
                  voteOnPost(post.id, optionId).catch((error) =>
                    setToast(
                      getErrorCode(error) === 'POST_40901'
                        ? '이미 다른 항목에 투표했어요'
                        : '투표하지 못했어요. 잠시 후 다시 시도해 주세요',
                    ),
                  )
                }
              />
            )}
            <div className="flex justify-center gap-2 pt-1.5">
              <button
                type="button"
                aria-pressed={liked}
                className={`border-grey-200 flex items-center gap-1.5 rounded-full border px-4.5 py-2.5 text-sm leading-snug font-medium ${
                  liked ? 'border-red-500 font-bold text-red-500' : 'text-grey-700'
                }`}
                onClick={likePost}
              >
                공감 {formatCount(post.likes)}
                <img src={liked ? iconHeartFill : iconHeart} alt="" width={18} height={18} />
              </button>
              <button
                type="button"
                className="border-grey-200 text-grey-700 flex items-center gap-1.5 rounded-full border px-4.5 py-2.5 text-sm leading-snug font-medium"
                onClick={share}
              >
                공유하기
                <img src={iconShare} alt="" width={18} height={18} />
              </button>
            </div>
          </article>

          <section className="border-grey-50 flex flex-col gap-5 border-t-8 px-5 pt-5">
            <h2 className="text-subtitle-1 text-grey-900 flex items-center gap-0.5 tracking-normal">
              댓글 {formatCount(Math.max(post.commentCount, post.comments.length))}개
              <img src={iconCommentChevron} alt="" width={18} height={18} />
            </h2>
            {commentsFailed && (
              <div role="alert" className="flex items-center justify-between gap-3">
                <p className="text-t7 text-red-500">댓글을 불러오지 못했어요</p>
                <button
                  type="button"
                  className="text-t7 border-grey-200 text-grey-700 shrink-0 rounded-full border px-3 py-1.5 font-medium"
                  onClick={reloadComments}
                >
                  다시 불러오기
                </button>
              </div>
            )}
            {/* 하단 바 「댓글」을 못 찾는 사람을 위해 제목 바로 아래에 입력칸 모양 */}
            {!composing && (
              <button
                type="button"
                className="bg-grey-50 text-grey-400 rounded-key px-4 py-3 text-left text-sm leading-normal"
                onClick={() => startComment({ replyTo: null })}
              >
                댓글을 남겨 주세요
              </button>
            )}
            {post.comments.length === 0 ? (
              commentsFailed ? null : (
                <p className="text-grey-500 py-6 text-center text-sm leading-normal">
                  아직 댓글이 없어요. 첫 댓글을 남겨 주세요.
                </p>
              )
            ) : (
              <ul className="flex flex-col gap-5">
                {comments.map((comment) => (
                  <CommentItem
                    key={comment.id}
                    comment={comment}
                    now={now}
                    best={comment.id === best?.id}
                    liked={!!comment.liked}
                    onLike={() => likeComment(comment.id)}
                    onReply={
                      comment.parentId
                        ? undefined
                        : () =>
                            startComment({ parentId: comment.id, replyTo: comment.author.nickname })
                    }
                    onDelete={() => setDeletingId(comment.id)}
                    onEdit={() =>
                      startComment({
                        replyTo: null,
                        editId: comment.id,
                        initialBody: comment.body,
                      })
                    }
                    onMore={() => setCommentMore(comment)}
                  />
                ))}
              </ul>
            )}
          </section>

          {composing && me ? (
            <CommentComposer
              // 고치기 · 답글 · 댓글을 다른 key로. 같은 댓글을 고치다 답글로 바꾸면 새로 시작
              key={
                composing.editId
                  ? `edit:${composing.editId}`
                  : composing.parentId
                    ? `reply:${composing.parentId}`
                    : 'post'
              }
              replyTo={composing.replyTo}
              nickname={me.nickname}
              asAuthor={mine}
              initialBody={composing.initialBody}
              onSubmit={async (body) => {
                // 서버에 남기면 닫고, 못 남기면 쓰던 댓글을 두고 안내
                try {
                  if (composing.editId) {
                    await editComment(post.id, composing.editId, body)
                    setComposing(null)
                    setToast('댓글을 고쳤어요')
                    return
                  }
                  await writeComment(post.id, body, composing.parentId)
                  setComposing(null)
                  setToast(composing.parentId ? '답글을 남겼어요' : '댓글을 남겼어요')
                } catch (error) {
                  const code = getErrorCode(error)
                  // 그사이 이용 제한이 걸렸으면 서버 기한 · 사유를 받아 시트로
                  if (code === 'COMMUNITY_40301') {
                    setComposing(null)
                    void syncRestriction()
                      .catch(() => null)
                      .finally(() => setRestrictedOpen(true))
                    return
                  }
                  setToast(
                    code === 'COMMENT_40401' || code === 'POST_40401'
                      ? '지워진 글이나 댓글이에요'
                      : composing.editId
                        ? '댓글을 고치지 못했어요. 잠시 후 다시 시도해 주세요'
                        : '댓글을 남기지 못했어요. 잠시 후 다시 시도해 주세요',
                  )
                }
              }}
              onClose={closeComposer}
            />
          ) : (
            <nav
              aria-label="글 메뉴"
              className="border-grey-100 fixed bottom-0 left-1/2 z-40 flex h-18 w-full max-w-107.5 -translate-x-1/2 items-center justify-between border-t bg-white px-5 pb-[max(--spacing(4),env(safe-area-inset-bottom))]"
            >
              <button
                type="button"
                className="text-grey-600 flex items-center gap-1.5 text-sm leading-snug font-medium"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                <img src={iconUp} alt="" width={20} height={20} />
                맨위로
              </button>
              <div className="flex items-center gap-4.5 text-sm leading-snug font-medium">
                <button
                  type="button"
                  aria-pressed={liked}
                  className={`flex items-center gap-1 ${liked ? 'font-bold text-red-500' : 'text-grey-600'}`}
                  onClick={likePost}
                >
                  <img src={liked ? iconHeartBarFill : iconHeartBar} alt="" width={20} height={20} />
                  공감 {formatCount(post.likes)}
                </button>
                <button
                  type="button"
                  className="text-grey-600 flex items-center gap-1"
                  onClick={() => startComment({ replyTo: null })}
                >
                  <img src={iconCommentBar} alt="" width={20} height={20} />
                  댓글 {formatCount(Math.max(post.commentCount, post.comments.length))}
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {deletingId && (
        <ConfirmDialog
          title="이 댓글을 지울까요?"
          description="지운 댓글은 되돌릴 수 없어요."
          confirmLabel="삭제"
          danger
          onConfirm={() => {
            setDeletingId(null)
            eraseComment(post.id, deletingId).then(
              () => setToast('댓글을 지웠어요'),
              () => setToast('댓글을 지우지 못했어요. 잠시 후 다시 시도해 주세요'),
            )
          }}
          onClose={closeDelete}
        />
      )}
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
            // 제한이 풀렸으면 시트만 닫고, 아니면 접수됨이 보이게 제한 시트로
            if (result === 'lifted') setAppealOpen(false)
            else closeAppeal()
            setToast(message)
          }}
          onClose={closeAppeal}
        />
      )}
      {moreOpen && (
        <PostMoreSheet
          mine={mine}
          onEdit={fromMore(() => navigate(`${ROUTES.COMMUNITY_WRITE}?edit=${post.id}`))}
          onDelete={fromMore(() => setConfirming('delete'))}
          onReport={fromMore(() =>
            setReportTarget({ type: 'POST', id: post.id, author: post.author }),
          )}
          onBlock={fromMore(() =>
            // 익명 글도 그 글로 안 볼 수 있음. 탈퇴한 회원은 서버가 막음
            canBlock(post.author) || isAnonymousAuthor(post.author)
              ? setConfirming('block')
              : setToast('탈퇴한 회원의 글은 안 보기로 할 수 없어요'),
          )}
          onCopyLink={fromMore(copyLink)}
          onClose={closeMore}
        />
      )}
      {commentMore && (
        <PostMoreSheet
          mine={false}
          onEdit={() => {}}
          onDelete={() => {}}
          onReport={() => {
            setReportTarget({ type: 'COMMENT', id: commentMore.id, author: commentMore.author })
            setCommentMore(null)
          }}
          // 익명 · 탈퇴한 사람 댓글은 안 보기로 할 수 없음
          onBlock={
            canBlock(commentMore.author)
              ? () => {
                  setBlockingAuthor(commentMore.author)
                  setCommentMore(null)
                }
              : undefined
          }
          onClose={() => setCommentMore(null)}
        />
      )}
      {reportTarget && (
        <ReportSheet
          onSubmit={(reason, detailText) => {
            const target = reportTarget
            setReportTarget(null)
            report(target.type, target.id, reason, detailText).then(
              // 걱정되는 글은 먼저 확인한다는 안내와 상담 전화를 시트로
              () => {
                if (reason === 'crisis') {
                  setCrisisReported(true)
                  return
                }
                // Figma U-13 신고 완료 토스트에서 바로 그 사람 글 안 보기
                const blockable =
                  canBlock(target.author) ||
                  (target.type === 'POST' && isAnonymousAuthor(target.author))
                setToastState({
                  message: '신고했어요. 운영정책에 따라 확인할게요.',
                  action: blockable
                    ? {
                        label: '이 사람 글 안 보기',
                        onClick: () =>
                          target.type === 'POST'
                            ? setConfirming('block')
                            : setBlockingAuthor(target.author),
                      }
                    : undefined,
                })
              },
              (error) => {
                const code = getErrorCode(error)
                setToast(
                  code === 'REPORT_40001'
                    ? target.type === 'POST'
                      ? '내 글은 신고할 수 없어요'
                      : '내 댓글은 신고할 수 없어요'
                    : code === 'POST_40401' || code === 'COMMENT_40401'
                      ? target.type === 'POST'
                        ? '이미 지워진 글이에요'
                        : '이미 지워진 댓글이에요'
                      : '신고하지 못했어요. 잠시 후 다시 시도해 주세요',
                )
              },
            )
          }}
          onClose={closeReport}
        />
      )}
      {crisisReported && <CrisisReportedSheet onClose={() => setCrisisReported(false)} />}
      {confirming === 'delete' && (
        <ConfirmDialog
          title="이 글을 지울까요?"
          description="지운 글과 달린 댓글은 되돌릴 수 없어요."
          confirmLabel="삭제"
          danger
          onConfirm={() => {
            setConfirming(null)
            // 서버에서 지운 뒤 기기에서도 빼고 나감. 이미 없는 글이어도 지운 걸로
            deletePost(post.id)
              .catch((error) => {
                if (getErrorCode(error) !== 'POST_40401') throw error
              })
              .then(
                () => {
                  removePost(post.id)
                  navigate(ROUTES.COMMUNITY, { replace: true })
                },
                () => setToast('글을 지우지 못했어요. 잠시 후 다시 시도해 주세요'),
              )
          }}
          onClose={closeConfirming}
        />
      )}
      {confirming === 'block' && (
        <ConfirmDialog
          title={
            isAnonymousAuthor(post.author)
              ? '이 익명 글쓴이의 글을 안 볼까요?'
              : `${post.author.nickname}님 글을 안 볼까요?`
          }
          description={
            isAnonymousAuthor(post.author)
              ? '이 사람의 익명 글과 댓글이 보이지 않아요. 마이 › 커뮤니티 설정에서 다시 볼 수 있어요.'
              : '이 사람의 글과 댓글이 보이지 않아요. 마이 › 커뮤니티 설정에서 다시 볼 수 있어요.'
          }
          confirmLabel="안 보기"
          onConfirm={() => {
            setConfirming(null)
            setLeavingPost(post)
            // 서버에 차단한 뒤 나감. 못 하면 글에 남아 안내
            blockOnServer(post.author, post.id).then(goBack, () => {
              setLeavingPost(null)
              setToast('안 보기로 하지 못했어요. 잠시 후 다시 시도해 주세요')
            })
          }}
          onClose={closeConfirming}
        />
      )}
      {blockingAuthor && (
        <ConfirmDialog
          title={`${blockingAuthor.nickname}님 글을 안 볼까요?`}
          description="이 사람의 글과 댓글이 보이지 않아요. 마이 › 커뮤니티 설정에서 다시 볼 수 있어요."
          confirmLabel="안 보기"
          onConfirm={() => {
            const author = blockingAuthor
            setBlockingAuthor(null)
            // 이 글 글쓴이면 글에서 나가고, 다른 댓글 글쓴이면 글에 남아 그 사람 댓글만 빠짐
            const isPostAuthor = author.id === post.author.id
            if (isPostAuthor) setLeavingPost(post)
            blockOnServer(author).then(
              () => (isPostAuthor ? goBack() : setToast('이 사람 글과 댓글을 안 보기로 했어요')),
              () => {
                setLeavingPost(null)
                setToast('안 보기로 하지 못했어요. 잠시 후 다시 시도해 주세요')
              },
            )
          }}
          onClose={() => setBlockingAuthor(null)}
        />
      )}
      {toastState && (
        <Toast message={toastState.message} action={toastState.action} onClose={closeToast} />
      )}
    </main>
  )
}

export default PostDetailPage
