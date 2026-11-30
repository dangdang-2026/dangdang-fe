import { useCallback, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import iconBack from '@/assets/icons/back.svg'
import iconInfoSm from '@/assets/icons/community/info-sm.svg'
import iconPencil from '@/assets/icons/community/pencil.svg'
import iconRefresh from '@/assets/icons/community/refresh.svg'
import iconSearchHeader from '@/assets/icons/community/search-header.svg'
import BottomSheet from '@/components/common/BottomSheet'
import Toast from '@/components/common/Toast'
import BoardNotice from '@/components/community/BoardNotice'
import BoardTabs, { type BoardTab } from '@/components/community/BoardTabs'
import CommunityEmpty from '@/components/community/CommunityEmpty'
import FilterChip from '@/components/community/FilterChip'
import MorePostsButton from '@/components/community/MorePostsButton'
import PopularList from '@/components/community/PopularList'
import PostRow from '@/components/community/PostRow'
import SortToggle from '@/components/community/SortToggle'
import { BOARD_LABEL, BOARD_ORDER, LATEST_ONLY_BOARDS } from '@/constants/community'
import { ROUTES, communityBoardPath, communityPostPath } from '@/constants/routes'
import { useGoBack } from '@/hooks/useGoBack'
import { useNow } from '@/hooks/useNow'
import { useOnline } from '@/hooks/useOnline'
import { usePostList } from '@/hooks/usePostList'
import type { PostAudience } from '@/api/posts'
import type { BoardKey, PostSort } from '@/types/community'
import { SkeletonList } from '@/components/common/Skeleton'

// 게시판 「전체」 필터. 글쓴이의 지금 임신 상태 기준(서버 audience)
const AUDIENCE_OPTIONS: { value: PostAudience; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'pregnant', label: '임신 중' },
  { value: 'postpartum', label: '출산 후' },
]

// 최신순만 쓰는 게시판 안내(Figma U-29)
const LATEST_ONLY_NOTE: Partial<Record<BoardKey, string>> = {
  diet: '식단은 사람마다 달라서 순위 없이 최신순으로 보여요',
  visit: '진료 후기는 사람마다 달라서 순위 없이 최신순으로 보여요',
}

const GUIDE_RULES = [
  '내 경험과 하루를 편하게 나눠 주세요.',
  '진단·처방·약 용량 이야기는 다니는 병원에 물어봐 주세요.',
  '다른 분의 숫자와 비교하거나 평가하지 않아요.',
]

const isBoardKey = (value?: string): value is BoardKey => BOARD_ORDER.includes(value as BoardKey)

// Figma U-21 카테고리 게시판 · U-05 글 없음 · U-29 식단 게시판(최신순만) · U-23 인기 게시판
function BoardPage() {
  const { board } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack(ROUTES.COMMUNITY)
  const now = useNow()
  const { online, recheck } = useOnline()
  const [sort, setSort] = useState<PostSort>('latest')
  const [audience, setAudience] = useState<PostAudience>('all')
  const [guideOpen, setGuideOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const closeGuide = useCallback(() => setGuideOpen(false), [])

  const popular = board === 'popular'
  const boardKey = isBoardKey(board) ? board : undefined
  const latestOnly = !!boardKey && LATEST_ONLY_BOARDS.includes(boardKey)
  const list = usePostList(
    { board: boardKey, sort: latestOnly ? 'latest' : sort, audience },
    !!boardKey,
  )
  if (!popular && !boardKey) return <Navigate to={ROUTES.COMMUNITY} replace />

  const label = popular ? '인기' : BOARD_LABEL[board as BoardKey]
  const boardPosts = list.posts
  const openPost = (id: string) => navigate(communityPostPath(id))
  const openPolicy = () => navigate(ROUTES.COMMUNITY_POLICY)

  const selectTab = (tab: BoardTab) => {
    if (tab === board) return
    if (tab === 'all') navigate(ROUTES.COMMUNITY)
    else if (tab === 'news') navigate(ROUTES.COMMUNITY_NEWS)
    else navigate(communityBoardPath(tab), { replace: true })
  }

  const notices = [
    { title: `${label} 게시판 이렇게 써 주세요`, onClick: () => setGuideOpen(true) },
    { title: '커뮤니티 운영정책 (10/19 업데이트)', onClick: openPolicy },
  ]

  return (
    <main className="pt-1.5">
      <header className="relative flex h-14 items-center justify-between px-4">
        <button type="button" aria-label="뒤로" onClick={goBack}>
          <img src={iconBack} alt="" width={24} height={24} />
        </button>
        <h1 className="text-subtitle-1 text-grey-900 absolute left-1/2 -translate-x-1/2 tracking-normal">
          커뮤니티
        </h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="검색"
            onClick={() => navigate(ROUTES.COMMUNITY, { state: { focusSearch: true } })}
          >
            <img src={iconSearchHeader} alt="" width={24} height={24} />
          </button>
          {/* Figma U-21 머리 글쓰기. 닉네임 · 이용 제한은 커뮤니티 메인 · 글쓰기 화면이 확인 */}
          <button
            type="button"
            className="bg-primary text-grey-900 flex items-center gap-1 rounded-full py-1.5 pr-3.5 pl-3 text-sm leading-snug font-bold"
            onClick={() =>
              navigate(
                boardKey ? `${ROUTES.COMMUNITY_WRITE}?board=${boardKey}` : ROUTES.COMMUNITY_WRITE,
              )
            }
          >
            <img src={iconPencil} alt="" width={16} height={16} />
            글쓰기
          </button>
        </div>
      </header>

      <BoardTabs active={board as BoardTab} onSelect={selectTab} />

      <p className="bg-grey-50 flex items-center gap-2 px-5 py-3.5">
        <img src={iconInfoSm} alt="" width={16} height={16} />
        <span className="text-grey-800 flex-1 text-sm leading-snug font-medium">
          진단·처방·약 이야기는 병원에 물어봐 주세요
        </span>
      </p>

      {!online || list.status === 'error' ? (
        <CommunityEmpty
          variant="sorry"
          title={online ? '글을 불러오지 못했어요' : '인터넷 연결이 끊겼어요'}
          description={
            online ? '잠시 후 다시 시도해 주세요.' : '인터넷 연결을 확인하고 다시 시도해 주세요.'
          }
          action={{
            icon: iconRefresh,
            label: '다시 불러오기',
            onClick: () => {
              recheck()
              list.reload()
            },
          }}
        />
      ) : popular ? (
        <PopularList now={now} onOpen={(post) => openPost(post.id)} onPolicy={openPolicy} />
      ) : (
        <>
          <div className="flex items-center justify-between px-5 pt-4 pb-1">
            <FilterChip
              title="대상"
              value={audience}
              options={AUDIENCE_OPTIONS}
              onChange={setAudience}
            />
            {latestOnly ? (
              <span className="text-t7 text-grey-900 leading-snug font-bold">최신순</span>
            ) : (
              <SortToggle value={sort} onChange={setSort} />
            )}
          </div>
          {latestOnly && boardKey && (
            <p className="text-grey-500 px-5 pt-1 text-xs leading-snug">
              {LATEST_ONLY_NOTE[boardKey]}
            </p>
          )}

          <ul className="px-5">
            {notices.map(({ title, onClick }) => (
              <li key={title}>
                <BoardNotice title={title} onClick={onClick} />
              </li>
            ))}
            {boardPosts.map((post) => (
              <li key={post.id}>
                <PostRow post={post} now={now} onClick={() => openPost(post.id)} />
              </li>
            ))}
          </ul>
          {list.hasNext && (
            <MorePostsButton
              loading={list.loadingMore}
              failed={list.moreFailed}
              onClick={list.loadMore}
            />
          )}

          {list.status === 'loading' && (
            <SkeletonList label="글을 불러오는 중이에요" card className="py-2" />
          )}
          {list.status === 'done' && boardPosts.length === 0 && (
            <CommunityEmpty
              variant="front"
              title="아직 글이 없어요"
              description="비슷한 시기를 지나는 분들께 첫 이야기를 남겨 주세요."
              action={{
                icon: iconPencil,
                label: '첫 글 쓰기',
                onClick: () => navigate(`${ROUTES.COMMUNITY_WRITE}?board=${board}`),
              }}
            />
          )}
        </>
      )}

      {guideOpen && (
        <BottomSheet label={`${label} 게시판 안내`} onClose={closeGuide}>
          <h2 className="text-t4 text-grey-900">{label} 게시판 이렇게 써 주세요</h2>
          <ul className="text-body-2 text-grey-700 flex list-disc flex-col gap-1.5 pl-5 font-normal">
            {GUIDE_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <button
            type="button"
            className="text-subtitle-1 bg-grey-100 text-grey-700 h-14 rounded-xl leading-none"
            onClick={closeGuide}
          >
            확인
          </button>
        </BottomSheet>
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default BoardPage
