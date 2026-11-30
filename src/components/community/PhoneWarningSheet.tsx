import iconAlert from '@/assets/icons/alert.svg'
import BottomSheet from '@/components/common/BottomSheet'

type PhoneWarningSheetProps = {
  // 글에서 찾은 번호
  phone: string
  // 고쳐 쓰기 · 시트 닫기: 올리지 않고 글쓰기로
  onBack: () => void
  onPostAnyway: () => void
}

const TITLE = '전화번호가 들어 있어요'

// 올리기 전 개인정보 안내. 서버는 안 거르니 앱에서 한 번 묻기
function PhoneWarningSheet({ phone, onBack, onPostAnyway }: PhoneWarningSheetProps) {
  return (
    <BottomSheet label={TITLE} onClose={onBack}>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-t4 text-grey-900 flex items-center gap-2">
          <img src={iconAlert} alt="" width={20} height={20} />
          {TITLE}
        </h2>
        <p className="text-grey-600 text-sm leading-normal">
          커뮤니티 글은 누구나 볼 수 있어요. 내 번호나 다른 사람 번호는 빼고 올려 주세요.
        </p>
      </div>
      <p className="text-t6 text-grey-900 rounded-xl bg-red-50 px-4 py-3.5 font-medium">
        “{phone}”
      </p>
      <button
        type="button"
        className="bg-primary text-grey-900 rounded-key py-4 text-base leading-snug font-bold"
        onClick={onBack}
      >
        번호 빼고 고쳐 쓰기
      </button>
      <button
        type="button"
        className="text-grey-600 self-center text-sm leading-snug font-medium underline"
        onClick={onPostAnyway}
      >
        그대로 올리기
      </button>
    </BottomSheet>
  )
}

export default PhoneWarningSheet
