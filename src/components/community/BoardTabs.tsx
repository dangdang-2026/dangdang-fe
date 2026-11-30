import { useEffect, useRef, useState } from 'react'
import iconCatAll from '@/assets/icons/community/cat-all.svg'
import iconCatAllActive from '@/assets/icons/community/cat-all-active.svg'
import iconCatNews from '@/assets/icons/community/cat-news.svg'
import iconCatNewsActive from '@/assets/icons/community/cat-news-active.svg'
import iconCatPopular from '@/assets/icons/community/cat-popular.svg'
import iconCatPopularActive from '@/assets/icons/community/cat-popular-active.svg'
import iconCheckYellow from '@/assets/icons/community/check-yellow.svg'
import iconCollapse from '@/assets/icons/community/collapse.svg'
import iconExpand from '@/assets/icons/community/expand.svg'
import { BOARD_ICON, BOARD_ICON_ACTIVE, BOARD_LABEL, BOARD_TABS } from '@/constants/community'
import type { BoardKey } from '@/types/community'

// 전체 · 당당 소식 · 인기 + 게시판
export type BoardTab = 'all' | 'news' | 'popular' | BoardKey

// 아이콘은 비활성 회색 · 활성 주황 두 벌
const TABS: { key: BoardTab; label: string; icon?: string; activeIcon?: string }[] = [
  { key: 'all', label: '전체', icon: iconCatAll, activeIcon: iconCatAllActive },
  { key: 'news', label: '당당 소식', icon: iconCatNews, activeIcon: iconCatNewsActive },
  { key: 'popular', label: '인기', icon: iconCatPopular, activeIcon: iconCatPopularActive },
  ...BOARD_TABS.map((key) => ({
    key,
    label: BOARD_LABEL[key],
    icon: BOARD_ICON[key],
    activeIcon: BOARD_ICON_ACTIVE[key],
  })),
]

type BoardTabsProps = {
  active: BoardTab
  onSelect: (tab: BoardTab) => void
}

// Figma U-01 · U-21 아이콘 카테고리 줄 · U-22 전체 펼침. 아이콘 없는 게시판은 펼침에서만
function BoardTabs({ active, onSelect }: BoardTabsProps) {
  const [expanded, setExpanded] = useState(false)
  const activeRef = useRef<HTMLButtonElement>(null)

  // 고른 칸이 가려지지 않게 가운데로
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [active])

  const select = (tab: BoardTab) => {
    setExpanded(false)
    onSelect(tab)
  }

  return (
    <>
      <div className="flex items-start gap-1 pt-1.5 pr-2 pb-3.5">
        <nav
          aria-label="카테고리"
          className="flex flex-1 [scrollbar-width:none] gap-1.5 overflow-x-auto pl-4"
        >
          {TABS.filter((tab) => tab.icon).map(({ key, label, icon, activeIcon }) => (
            <button
              key={key}
              ref={key === active ? activeRef : undefined}
              type="button"
              aria-current={key === active ? 'page' : undefined}
              className="flex w-16 shrink-0 flex-col items-center gap-1.5"
              onClick={() => select(key)}
            >
              <span
                className={`flex size-13 items-center justify-center rounded-2xl border-2 ${
                  key === active ? 'border-primary bg-yellow-50' : 'bg-grey-100 border-transparent'
                }`}
              >
                <img src={key === active ? activeIcon : icon} alt="" width={28} height={28} />
              </span>
              <span
                className={`text-xs leading-snug ${
                  key === active ? 'text-grey-900 font-bold' : 'text-grey-700 font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          ))}
        </nav>
        <button
          type="button"
          aria-label="카테고리 펼치기"
          aria-expanded={expanded}
          className="flex h-13 w-8 shrink-0 items-center justify-center"
          onClick={() => setExpanded(true)}
        >
          <img src={iconExpand} alt="" width={20} height={20} />
        </button>
      </div>

      {expanded && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="닫기"
            className="animate-fade-in absolute inset-0 bg-black/45"
            onClick={() => setExpanded(false)}
          />
          <section
            aria-label="카테고리"
            className="absolute top-0 left-1/2 w-full max-w-107.5 -translate-x-1/2 rounded-b-3xl bg-white pt-[calc(--spacing(1.5)+env(safe-area-inset-top))]"
          >
            <div className="flex flex-col gap-1 pt-3 pr-4 pb-7 pl-5">
              <div className="flex items-center justify-between pb-2">
                <h2 className="text-t6 text-grey-500 font-bold">카테고리</h2>
                <button
                  type="button"
                  aria-label="카테고리 접기"
                  className="border-grey-200 flex h-7.5 w-8.5 items-center justify-center rounded-lg border"
                  onClick={() => setExpanded(false)}
                >
                  <img src={iconCollapse} alt="" width={16} height={16} />
                </button>
              </div>
              <ul className="grid grid-cols-2">
                {TABS.map(({ key, label }) => (
                  <li key={key}>
                    <button
                      type="button"
                      className={`text-subtitle-1 flex items-center gap-1.5 py-3.5 tracking-normal ${
                        key === active ? 'text-grey-900' : 'text-grey-600 font-medium'
                      }`}
                      onClick={() => select(key)}
                    >
                      {label}
                      {key === active && (
                        <img src={iconCheckYellow} alt="선택됨" width={16} height={16} />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default BoardTabs
