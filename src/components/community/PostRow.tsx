import { BOARD_LABEL } from '@/constants/community'
import type { Post } from '@/types/community'
import {
  formatAuthorWeek,
  formatCount,
  formatRelativeTime,
  splitHighlight,
} from '@/utils/community'

type PostRowProps = {
  post: Post
  now: Date
  // 인기 게시판 순위(1부터). 있으면 왼쪽에 번호 · 아래 베스트 댓글 한 줄
  rank?: number
  // 검색어. 제목에서 노랗게 강조
  highlight?: string
  onClick: () => void
}

// Figma U-01 · U-21 · U-23 · U-29 글 카드. 게시판 · 글쓴이 · 시간, 제목, 본문 한 줄, 공감 · 댓글
function PostRow({ post, now, rank, highlight = '', onClick }: PostRowProps) {
  const week = formatAuthorWeek(post.author)
  const best = rank ? (post.bestComment ?? null) : null

  return (
    <button
      type="button"
      className="border-grey-100 flex w-full gap-3 border-b py-4.5 text-left"
      onClick={onClick}
    >
      {rank && (
        <span className="text-subtitle-1 text-grey-900 w-4 shrink-0 text-center">{rank}</span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-grey-500 flex items-center gap-1.5 text-xs leading-snug">
          <span className="truncate">
            {BOARD_LABEL[post.board]} · {post.author.nickname}
          </span>
          {week && (
            <span className="bg-grey-100 text-grey-600 shrink-0 rounded-sm px-1.5 py-px font-medium">
              {week}
            </span>
          )}
          <span className="ml-auto shrink-0">{formatRelativeTime(post.createdAt, now)}</span>
        </span>
        <span className="text-grey-900 w-full truncate text-base leading-snug font-bold">
          {post.hidden
            ? '운영정책에 따라 가려진 글이에요'
            : splitHighlight(post.title, highlight).map((part, index) =>
                part.match ? (
                  <mark key={index} className="bg-transparent text-yellow-600">
                    {part.text}
                  </mark>
                ) : (
                  part.text
                ),
              )}
        </span>
        {!post.hidden && (
          <span className="text-t7 text-grey-600 w-full truncate leading-snug">{post.body}</span>
        )}
        <span className="text-grey-500 text-xs leading-snug">
          공감 {formatCount(post.likes)} · 댓글 {formatCount(post.commentCount)}
        </span>
        {best && (
          <span className="bg-grey-50 text-t7 mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 leading-snug">
            <span aria-hidden className="text-grey-400">
              ↳
            </span>
            <span className="text-grey-700 min-w-0 flex-1 truncate">{best.body}</span>
          </span>
        )}
      </span>
    </button>
  )
}

export default PostRow
