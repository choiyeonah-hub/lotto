/** 방 패널: 고무줄 상자, 방 꾸미기, 소품 메모, 개인정보. */
import { useState } from 'react'
import { PROP_CATALOG, propById } from '../data/props'
import { RUBBER_BAND_BOX, wipeAll } from '../services/storage'
import { useStore } from '../state/store'

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="sheet" role="dialog" aria-label={title}>
      <div className="sheet-head">
        <h2>{title}</h2>
        <button className="x" onClick={onClose} aria-label="닫기">
          ✕
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </div>
  )
}

function MemoryList({ objectId }: { objectId: string }) {
  const notes = useStore((s) => s.memories[objectId]?.notes ?? [])
  const last = useStore((s) => s.lastSavedNoteId)
  const removeNote = useStore((s) => s.removeNote)
  const addNote = useStore((s) => s.addNote)
  const [text, setText] = useState('')
  return (
    <>
      {notes.length === 0 ? (
        <p className="muted">아직 담긴 말이 없어요. 원할 때 천천히 채워도 괜찮아요.</p>
      ) : (
        <ul className="notes">
          {notes.map((n) => (
            <li key={n.id} className={n.id === last ? 'fresh' : ''}>
              <q>{n.text}</q>
              <span className="meta">
                {n.context ? `${n.context} · ` : ''}
                {new Date(n.createdAt).toLocaleDateString('ko-KR')} · {n.source === 'dialogue' ? '대화에서' : '직접 쓴 말'}
                {n.alsoForMe ? ' · 지금의 나에게도' : ''}
              </span>
              <button className="link" onClick={() => void removeNote(objectId, n.id)}>
                지우기
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="free"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          void addNote(objectId, text.trim())
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="이 물건에 남길 말이나 기억" maxLength={200} aria-label="메모 입력" />
        <button type="submit" disabled={!text.trim()}>
          남기기
        </button>
      </form>
    </>
  )
}

export function Panels() {
  const panel = useStore((s) => s.panel)
  const open = useStore((s) => s.openPanel)
  const close = () => open(null)
  const beginPlace = useStore((s) => s.beginPlace)

  switch (panel) {
    case 'memoryBox':
      return (
        <Sheet title="고무줄 상자" onClose={close}>
          <p className="muted">놀이 뒤 대화에서 어린 나에게 해준 말이 여기에 담겨요.</p>
          <MemoryList objectId={RUBBER_BAND_BOX} />
        </Sheet>
      )
    case 'decorate':
      return (
        <Sheet title="방 꾸미기 · 소품" onClose={close}>
          <p className="muted">고른 뒤 방바닥을 눌러 놓아요. 놓은 소품을 누르면 돌리기·옮기기·메모.</p>
          <div className="grid">
            {PROP_CATALOG.map((p) => (
              <button
                key={p.id}
                className="card"
                onClick={() => {
                  beginPlace(p.id)
                  close()
                }}
              >
                <b>{p.name}</b>
                <span>{p.description}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )
    case 'info':
      return (
        <Sheet title="개인정보 · 준비 중인 것" onClose={close}>
          <p className="muted">모든 기록은 이 기기 브라우저(IndexedDB)에만 저장되고 서버로 보내지 않아요. 휴식·기억 탐색을 돕는 체험이며 치료나 진단을 하지 않습니다.</p>
          <p className="fine">준비 중: AI 연결 · 사진 아바타 · 함께 놀기 · 다른 골목 놀이 · 환경음</p>
          <button
            className="danger"
            onClick={async () => {
              if (!confirm('이 기기에 저장된 방 배치와 상자의 말을 모두 지울까요?')) return
              await wipeAll()
              location.reload()
            }}
          >
            내 기록 모두 지우기
          </button>
        </Sheet>
      )
    default:
      return null
  }
}

/** 방에서 선택한 소품의 조작 바 */
export function PropActions() {
  const selected = useStore((s) => s.selected)
  const placed = useStore((s) => s.room.find((p) => p.id === s.selected))
  const rotate = useStore((s) => s.rotateSelected)
  const remove = useStore((s) => s.removeSelected)
  const beginPlace = useStore((s) => s.beginPlace)
  const select = useStore((s) => s.select)
  const [memo, setMemo] = useState(false)
  if (!selected || !placed) return null
  const def = propById(placed.propId)
  return (
    <div className="propbar" role="toolbar" aria-label="소품 조작">
      <b>{def?.name}</b>
      <button onClick={() => rotate(Math.PI / 4)}>↻ 돌리기</button>
      <button onClick={() => beginPlace(placed.propId, placed.id)}>✥ 옮기기</button>
      <button onClick={() => setMemo((m) => !m)}>✎ 기억 남기기</button>
      <button onClick={remove}>치우기</button>
      <button className="x" onClick={() => select(null)} aria-label="선택 해제">
        ✕
      </button>
      {memo && (
        <div className="propmemo">
          <MemoryList objectId={placed.id} />
        </div>
      )}
    </div>
  )
}
