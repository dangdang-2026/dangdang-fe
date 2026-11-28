type MorePostsButtonProps = {
  loading: boolean
  // 기본은 글 더 보기. 내 댓글 목록은 댓글 더 보기
  label?: string
  // 다음 장을 못 받았으면 안내하고 다시 누르게
  failed?: boolean
  onClick: () => void
}

// 글 목록 다음 장. Figma에 없어 기존 회색 버튼 모양
function MorePostsButton({
  loading,
  label = '글 더 보기',
  failed = false,
  onClick,
}: MorePostsButtonProps) {
  return (
    <div className="flex flex-col items-center gap-2 px-5 py-4">
      {failed && !loading && (
        <p role="alert" className="text-t7 text-red-500">
          더 불러오지 못했어요. 다시 눌러 주세요
        </p>
      )}
      <button
        type="button"
        disabled={loading}
        className="text-t7 border-grey-200 text-grey-700 rounded-full border px-4 py-2 font-medium"
        onClick={onClick}
      >
        {loading ? '불러오는 중…' : failed ? '다시 불러오기' : label}
      </button>
    </div>
  )
}

export default MorePostsButton
