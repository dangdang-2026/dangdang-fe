import { useState } from 'react'
import iconInfo from '@/assets/icons/info-md.svg'
import BottomSheet from '@/components/common/BottomSheet'

const QUESTION_MAX_LENGTH = 100

type QuestionSheetProps = {
  // 다음 진료일 칩. 모르면 없음
  visitLabel?: string
  onSave: (text: string) => void
  onClose: () => void
}

// Figma C-05 물어볼 것 적기
function QuestionSheet({ visitLabel, onSave, onClose }: QuestionSheetProps) {
  const [text, setText] = useState('')
  const trimmed = text.trim()
  // 넘치면 잘라 내지 않고 글자 수를 빨갛게, 저장은 막음
  const over = trimmed.length > QUESTION_MAX_LENGTH

  return (
    <BottomSheet label="물어볼 것 적기" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-t4 text-grey-900">물어볼 것 적기</h2>
        {visitLabel && (
          <span className="bg-grey-100 text-grey-600 rounded-full px-2.5 py-1 text-xs leading-normal font-bold">
            {visitLabel}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-t7 text-grey-700 font-bold">물어볼 것</span>
        <textarea
          autoFocus
          rows={3}
          placeholder="예: 식후 2시간으로 바꿔도 되나요?"
          value={text}
          aria-invalid={over}
          aria-describedby="question-count"
          className={`bg-grey-50 text-grey-900 placeholder:text-grey-400 resize-none rounded-2xl border-2 px-4 py-3.5 text-base leading-normal font-medium outline-none focus:bg-white ${
            over ? 'border-red-500' : 'focus:border-primary border-transparent'
          }`}
          onChange={(event) => setText(event.target.value)}
        />
        <span
          id="question-count"
          className={`text-t7 self-end ${over ? 'font-bold text-red-500' : 'text-grey-500'}`}
        >
          {over && `${QUESTION_MAX_LENGTH}자까지 적을 수 있어요 · `}
          {trimmed.length}/{QUESTION_MAX_LENGTH}
        </span>
      </label>

      <p className="bg-grey-50 rounded-key flex items-center gap-2 px-3.5 py-3">
        <img src={iconInfo} alt="" width={16} height={16} />
        <span className="text-body-3 text-grey-700">진료 리포트 마지막에 함께 들어가요</span>
      </p>

      <button
        type="button"
        disabled={!trimmed || over}
        className="text-subtitle-1 disabled:bg-grey-100 disabled:text-grey-400 bg-primary h-14 rounded-xl leading-none text-white"
        onClick={() => onSave(trimmed)}
      >
        저장
      </button>
    </BottomSheet>
  )
}

export default QuestionSheet
