import iconAdd from '@/assets/icons/chat/add.svg'
import iconEdit from '@/assets/icons/chat/edit.svg'
import ChatActionButton from '@/components/chat/ChatActionButton'

type DraftCardProps = {
  text: string
  added: boolean
  onAdd: () => void
  onEdit: () => void
}

// Figma Q-04 물어볼 말 초안 · Q-05 추가됨
function DraftCard({ text, added, onAdd, onEdit }: DraftCardProps) {
  return (
    <section className="border-grey-200 flex w-full flex-col gap-2.5 rounded-2xl border bg-white p-4">
      <p className="text-grey-600 text-xs leading-snug font-medium">
        {added ? '물어볼 말' : '물어볼 말 · 초안'}
      </p>
      <p className="text-body-2 text-grey-900 leading-relaxed">{text}</p>
      {/* 추가하면 버튼을 빼고 토스트로 진료 탭 안내 */}
      {!added && (
        <div className="flex gap-2">
          <ChatActionButton icon={iconAdd} primary onClick={onAdd}>
            물어볼 것에 추가
          </ChatActionButton>
          <ChatActionButton icon={iconEdit} onClick={onEdit}>
            고치기
          </ChatActionButton>
        </div>
      )}
    </section>
  )
}

export default DraftCard
