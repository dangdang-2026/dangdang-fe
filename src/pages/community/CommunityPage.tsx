import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { getErrorCode } from '@/api/axios'
import { createCommunityProfile } from '@/api/communityProfile'
import iconCardClose from '@/assets/icons/community/card-close.svg'
import iconCatAll from '@/assets/icons/community/cat-all.svg'
import iconCatNews from '@/assets/icons/community/cat-news.svg'
import iconCatPopular from '@/assets/icons/community/cat-popular.svg'
import iconInfo from '@/assets/icons/community/info.svg'
import iconNewsCheck from '@/assets/icons/community/news-check.svg'
import iconNoticeClose from '@/assets/icons/community/notice-close.svg'
import iconPencil from '@/assets/icons/community/pencil.svg'
import iconRefresh from '@/assets/icons/community/refresh.svg'
import iconSearch from '@/assets/icons/community/search.svg'
import iconClear from '@/assets/icons/clear.svg'
import iconBell from '@/assets/icons/my/bell.svg'
import Toast from '@/components/common/Toast'
import CommunityEmpty from '@/components/community/CommunityEmpty'
import MorePostsButton from '@/components/community/MorePostsButton'
import NicknameSheet from '@/components/community/NicknameSheet'
import PostCard from '@/components/community/PostCard'
import SearchResults from '@/components/community/SearchResults'
import SortToggle from '@/components/community/SortToggle'
import { BOARD_ICON, BOARD_LABEL, BOARD_ORDER } from '@/constants/community'
import { ROUTES, communityBoardPath, communityPostPath } from '@/constants/routes'
import { useNow } from '@/hooks/useNow'
import { useOnline } from '@/hooks/useOnline'
import { usePostList } from '@/hooks/usePostList'
import { syncBlocks, syncCommunityProfile, useCommunityStore } from '@/stores/useCommunityStore'
import { getAnnouncementLabel, useAnnouncement, useOpenAnnouncement } from '@/hooks/useAnnouncement'
import type { PostSort } from '@/types/community'
import { formatShortDate, parseDateKey } from '@/utils/date'

type Category = { key: string; label: string; icon: string; onClick: () => void }

// Figma U-01 커뮤니티 메인 · U-06·U-07 검색 · U-08 불러오지 못함
function CommunityPage() {
  const navigate = useNavigate()
  // 검색어는 주소에 남겨 글을 보고 돌아와도 유지
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const searching = query.trim() !== ''
  // 게시판·글 보기의 검색 버튼으로 오면 바로 입력
  const focusSearch = !!(useLocation().state as { focusSearch?: boolean } | null)?.focusSearch
  const now = useNow()
  const { online, recheck } = useOnline()
  const [sort, setSort] = useState<PostSort>('popular')
  // 메인은 전체 게시판. 검색 중엔 검색 결과가 따로 받음
  const list = usePostList({ sort }, !searching)
  // 다른 기기에서 안 보기 · 다시 보기를 바꿨을 수 있어 화면을 열 때 다시 받음
  useEffect(() => {
    syncBlocks().catch(() => {})
  }, [])
  const noticeDismissed = useCommunityStore((state) => state.noticeDismissed)
  const dismissNotice = useCommunityStore((state) => state.dismissNotice)
  const dismissedNewsId = useCommunityStore((state) => state.dismissedNewsId)
  const dismissNewsCard = useCommunityStore((state) => state.dismissNewsCard)
  // 메인에는 서버에 걸린 소식 · 광고 카드 한 장. 닫은 카드만 숨김
  const announcement = useAnnouncement('COMMUNITY')
  const openAnnouncement = useOpenAnnouncement()
  const nickname = useCommunityStore((state) => state.nickname)
  const setNickname = useCommunityStore((state) => state.setNickname)
  // 닉네임이 없으면 처음 들어올 때 바로 정하기
  const [nicknameOpen, setNicknameOpen] = useState(nickname === null)
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const closeNickname = useCallback(() => setNicknameOpen(false), [])
  // 소식에 연결된 카드 요약. 내려간 카드는 수가 0이라 없는 걸로
  const linkedCard =
    announcement?.card && announcement.card.slideCount > 0 ? announcement.card : null
  const linkedCheckedOn = parseDateKey(linkedCard?.checkedOn ?? null)

  // 글쓰기는 닉네임을 정한 뒤에
  const startWriting = () => {
    if (nickname) navigate(ROUTES.COMMUNITY_WRITE)
    else setNicknameOpen(true)
  }
  const categories: Category[] = [
    {
      key: 'news',
      label: '당당 소식',
      icon: iconCatNews,
      onClick: () => navigate(ROUTES.COMMUNITY_NEWS),
    },
    {
      key: 'popular',
      label: '인기',
      icon: iconCatPopular,
      onClick: () => navigate(communityBoardPath('popular')),
    },
    ...BOARD_ORDER.flatMap((board) => {
      const icon = BOARD_ICON[board]
      if (!icon) return []
      return [
        {
          key: board,
          label: BOARD_LABEL[board],
          icon,
          onClick: () => navigate(communityBoardPath(board)),
        },
      ]
    }),
  ]

  return (
    <main className="pt-1.5">
      <header className="flex items-center justify-between px-5 py-2">
        <h1 className="text-t3 text-grey-900">커뮤니티</h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="알림 설정"
            onClick={() => navigate(ROUTES.MY_NOTIFICATIONS)}
          >
            <img src={iconBell} alt="" width={24} height={24} />
          </button>
          <button
            type="button"
            className="bg-primary text-grey-900 flex items-center gap-1 rounded-full py-1.5 pr-3.5 pl-3 text-sm leading-snug font-bold"
            onClick={startWriting}
          >
            <img src={iconPencil} alt="" width={16} height={16} />
            글쓰기
          </button>
        </div>
      </header>

      <div className="px-5 pt-2 pb-3">
        <label className="bg-grey-50 focus-within:border-primary flex w-full items-center gap-2 rounded-xl border-2 border-transparent px-3.5 py-2.5 focus-within:bg-white">
          <img src={iconSearch} alt="" width={20} height={20} />
          <input
            type="search"
            value={query}
            aria-label="커뮤니티 검색"
            autoFocus={focusSearch}
            placeholder="궁금한 걸 검색해 보세요"
            className="text-t6 text-grey-900 placeholder:text-grey-400 min-w-0 flex-1 bg-transparent outline-none [&::-webkit-search-cancel-button]:hidden"
            onChange={(event) =>
              setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })
            }
          />
          {query && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => setParams({}, { replace: true })}
            >
              <img src={iconClear} alt="" width={18} height={18} />
            </button>
          )}
        </label>
      </div>

      {searching ? (
        <SearchResults
          query={query}
          now={now}
          onOpen={(post) => navigate(communityPostPath(post.id))}
          onAsk={() =>
            navigate(ROUTES.ASK, { state: { ask: `${query.trim()} 물어볼 말 정리해 줘` } })
          }
          onWrite={startWriting}
        />
      ) : (
        <>
          <nav
            aria-label="카테고리"
            className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 pt-1.5 pb-3.5"
          >
            <span className="flex w-16 shrink-0 flex-col items-center gap-1.5">
              <span className="border-primary flex size-13 items-center justify-center rounded-2xl border-2 bg-yellow-100">
                <img src={iconCatAll} alt="" width={28} height={28} />
              </span>
              <span className="text-grey-900 text-xs leading-snug font-bold">전체</span>
            </span>
            {categories.map(({ key, label, icon, onClick }) => (
              <button
                key={key}
                type="button"
                className="flex w-16 shrink-0 flex-col items-center gap-1.5"
                onClick={onClick}
              >
                <span className="flex size-13 items-center justify-center rounded-2xl bg-yellow-50">
                  <img src={icon} alt="" width={28} height={28} />
                </span>
                <span className="text-grey-700 text-xs leading-snug font-medium">{label}</span>
              </button>
            ))}
          </nav>

          {!online || list.status === 'error' ? (
            <CommunityEmpty
              variant="sorry"
              title="글을 불러오지 못했어요"
              description="인터넷 연결을 확인하고 다시 시도해 주세요."
              action={{
                icon: iconRefresh,
                label: '다시 불러오기',
                onClick: () => {
                  recheck()
                  list.reload()
                },
              }}
            />
          ) : (
            <>
              {!noticeDismissed && (
                <div className="px-5 pb-2">
                  <p className="bg-grey-50 flex items-center gap-2 rounded-full py-2.5 pr-3 pl-3.5">
                    <img src={iconInfo} alt="" width={18} height={18} />
                    <span className="text-t7 text-grey-700 flex-1 leading-snug font-medium">
                      진단·처방·약 이야기는 병원에 물어봐 주세요
                    </span>
                    <button type="button" aria-label="안내 닫기" onClick={dismissNotice}>
                      <img src={iconNoticeClose} alt="" width={16} height={16} />
                    </button>
                  </p>
                </div>
              )}

              {announcement && dismissedNewsId !== announcement.id && (
                <div className="px-5 pb-2">
                  <div className="flex items-center gap-3 rounded-2xl bg-yellow-50 p-3">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      onClick={() => openAnnouncement(announcement)}
                    >
                      <span className="rounded-tag text-caption text-grey-800 flex size-14 shrink-0 items-start bg-white p-2 font-bold">
                        {announcement.kind === 'AD'
                          ? 'AD'
                          : linkedCard
                            ? `${linkedCard.slideCount}장`
                            : '소식'}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-caption text-grey-800 flex items-center gap-1 font-bold">
                          <img src={iconNewsCheck} alt="" width={12} height={12} />
                          {getAnnouncementLabel(announcement)}
                        </span>
                        <span className="text-grey-900 truncate text-sm leading-snug font-bold">
                          {announcement.title}
                        </span>
                        {linkedCard && (
                          <span className="text-caption text-grey-700 font-normal">
                            {[
                              `출처 ${linkedCard.sourceCount}`,
                              linkedCheckedOn && `확인일 ${formatShortDate(linkedCheckedOn)}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="당당 소식 닫기"
                      onClick={() => dismissNewsCard(announcement.id)}
                    >
                      <img src={iconCardClose} alt="" width={16} height={16} />
                    </button>
                  </div>
                </div>
              )}

              <div className="border-grey-50 mt-2 flex justify-end border-t-8 px-5 pt-2.5 pb-1.5">
                <SortToggle value={sort} onChange={setSort} />
              </div>
              <ul>
                {list.posts.map((post) => (
                  <li key={post.id}>
                    <PostCard
                      post={post}
                      now={now}
                      onClick={() => navigate(communityPostPath(post.id))}
                    />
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
              {list.status !== 'done' || list.posts.length === 0 ? (
                <p className="text-grey-500 py-12 text-center text-sm leading-normal">
                  {list.status === 'loading'
                    ? '글을 불러오는 중이에요'
                    : sort === 'popular'
                      ? '오늘 인기 글이 아직 없어요'
                      : '아직 올라온 글이 없어요'}
                </p>
              ) : null}
            </>
          )}
        </>
      )}

      {/* 서버에서 닉네임을 받아 오면 시트를 닫음 */}
      {nicknameOpen && !nickname && (
        <NicknameSheet
          onSubmit={async (name, showWeek) => {
            try {
              const profile = await createCommunityProfile(name, showWeek)
              setNickname(profile.nickname, profile.showWeek)
              setNicknameOpen(false)
              setToast(`‘${profile.nickname}’ 님, 반가워요`)
              return null
            } catch (error) {
              // 다른 기기에서 이미 만든 프로필이면 서버 닉네임으로 맞춤
              if (getErrorCode(error) === 'COMMUNITY_40902') {
                await syncCommunityProfile().catch(() => {})
                if (useCommunityStore.getState().nickname) return null
              }
              // 시트는 열어 둬 다른 이름으로 다시 시도
              return getErrorCode(error) === 'COMMUNITY_40901'
                ? '그 사이 누가 이 이름을 쓰기 시작했어요. 다른 이름을 골라 주세요'
                : '닉네임을 저장하지 못했어요. 잠시 후 다시 시도해 주세요'
            }
          }}
          onPolicy={() => navigate(ROUTES.COMMUNITY_POLICY)}
          onClose={closeNickname}
        />
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </main>
  )
}

export default CommunityPage
