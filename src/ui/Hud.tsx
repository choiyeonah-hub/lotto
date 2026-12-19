/** 타이틀, 상단 바, 상호작용 안내, 고무줄 박자판, 자막. */
import { useState } from 'react'
import { LEVELS, ROUND, type PressAction } from '../game/rubberBand'
import { pushAction } from '../state/input'
import { setSoundOn, soundOn, unlockAudio } from '../state/sound'
import { DEVICE, useStore } from '../state/store'

export const KEY_LABEL: Record<PressAction, { key: string; name: string }> = {
  jump: { key: 'Space', name: '점프' },
  step: { key: 'J', name: '밟기' },
  hook: { key: 'K', name: '걸기' },
  turn: { key: 'L', name: '돌기' },
}

export function Title() {
  const start = () => {
    unlockAudio()
    useStore.getState().go('alley', 'band')
  }
  return (
    <div className="title" onClick={start} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && start()}>
      <div className="title-card">
        <h1>
          by<span>1998</span>
        </h1>
        <p className="sub">1998년 골목, 고무줄 앞에서</p>
        <button className="primary big">고무줄 하러 가기</button>
        <p className="fine">휴식·기억 탐색을 위한 체험이에요. 치료나 진단을 하지 않아요.</p>
      </div>
    </div>
  )
}

export function TopBar() {
  const scene = useStore((s) => s.scene)
  const open = useStore((s) => s.openPanel)
  const go = useStore((s) => s.go)
  const [sound, setSound] = useState(soundOn)
  const room = scene === 'room'
  return (
    <div className="topbar">
      <span className="place">{room ? '나의 방' : '1998년 골목'}</span>
      <div className="tools">
        {room && <button onClick={() => open('decorate')}>꾸미기</button>}
        {room && <button onClick={() => open('memoryBox')}>상자</button>}
        {room && <button onClick={() => go('alley', 'fromRoom')}>나가기</button>}
        <button
          onClick={() => {
            unlockAudio()
            setSoundOn(!sound)
            setSound(!sound)
          }}
          aria-label={sound ? '박자 소리 끄기' : '박자 소리 켜기'}
        >
          {sound ? '🔊' : '🔇'}
        </button>
        <button onClick={() => open('info')} aria-label="개인정보 · 준비 중인 것">
          ⓘ
        </button>
      </div>
    </div>
  )
}

export function InteractPrompt() {
  const nearby = useStore((s) => s.nearby)
  const dialogue = useStore((s) => s.dialogue)
  const placing = useStore((s) => s.placing)
  if (placing)
    return (
      <div className="prompt">
        방바닥을 눌러 놓아요 · <button onClick={() => useStore.getState().select(null)}>취소</button>
      </div>
    )
  if (!nearby || dialogue) return null
  return (
    <button className="prompt" onClick={() => pushAction('interact')}>
      {!DEVICE.touch && <kbd>E</kbd>} {nearby.label}
    </button>
  )
}

/** 고무줄놀이 중: 지금 박자의 구호와 눌러야 할 키를 크게 보여 준다 */
export function BandBoard() {
  const band = useStore((s) => s.band)
  const endBand = useStore((s) => s.endBand)
  if (!band || band.done) return null
  const k = band.key ? KEY_LABEL[band.key] : null
  return (
    <div className="band" aria-live="polite">
      <div className="levels">
        {LEVELS.map((l, i) => (
          <span key={l.label} className={i === band.level ? 'now' : i <= band.best ? 'ok' : ''}>
            {l.label}
          </span>
        ))}
      </div>
      <p className="chant" data-index={band.index}>
        {band.beat || '　'}
      </p>
      <p className="keybadge">{k ? (DEVICE.touch ? k.name : `${k.key} · ${k.name}`) : '　'}</p>
      <ol className="dots">
        {ROUND.map((_, i) => (
          <li key={i} className={i < band.index ? 'ok' : i === band.index ? 'now' : ''} />
        ))}
      </ol>
      <p className="band-msg">{band.message}</p>
      <button className="soft" onClick={endBand}>
        그만하기
      </button>
    </div>
  )
}

export function Subtitle() {
  const text = useStore((s) => s.subtitle)
  if (!text) return null
  return (
    <div className="subtitle" role="status">
      {text}
    </div>
  )
}

/** 놀이 중이 아닐 때 한 줄 조작 안내 (PC만) */
export function Help() {
  const band = useStore((s) => s.band)
  const scene = useStore((s) => s.scene)
  if (band || DEVICE.touch) return null
  return <p className="help">WASD 이동 · E 하기 · 드래그 시점{scene === 'alley' ? ' · 고무줄은 동쪽 공터, 초록 대문이 우리 집' : ''}</p>
}
