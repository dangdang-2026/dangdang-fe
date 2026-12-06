import BottomSheet from '@/components/common/BottomSheet'

type LogoutSheetProps = {
  // 아직 서버에 못 보낸 기록 수. 로그아웃하면 사라짐
  unsentCount: number
  onLogout: () => void
  onClose: () => void
}

// Figma M-10 로그아웃 확인
function LogoutSheet({ unsentCount, onLogout, onClose }: LogoutSheetProps) {
  return (
    <BottomSheet label="로그아웃" onClose={onClose}>
      <h2 className="text-t4 text-grey-900">로그아웃할까요?</h2>
      {unsentCount > 0 ? (
        <p className="text-t6 text-grey-700">
          아직 보내지 못한 기록이 {unsentCount}개 있어요.
          <br />
          지금 로그아웃하면 이 기록은 사라져요. 인터넷에 연결된 뒤 로그아웃해 주세요.
        </p>
      ) : (
        <p className="text-t6 text-grey-700">
          기록은 그대로 남아 있어요.
          <br />
          다시 로그인하면 이어서 볼 수 있어요.
        </p>
      )}
      <button
        type="button"
        className="text-subtitle-1 bg-primary mt-6 h-14 rounded-xl leading-none text-white"
        onClick={onLogout}
      >
        {unsentCount > 0 ? '그래도 로그아웃' : '로그아웃'}
      </button>
      <button type="button" className="text-grey-600 py-1 text-sm leading-normal" onClick={onClose}>
        취소
      </button>
    </BottomSheet>
  )
}

export default LogoutSheet
