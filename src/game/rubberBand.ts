/**
 * 고무줄놀이 박자 판정 (순수 로직).
 * 실제 놀이처럼 구호 박자에 맞춰 동작을 이어 가고, 한 판을 해내면 줄이 한 칸 올라간다.
 * 한 박자의 성공 = 그 박자에 맞는 키를 눌렀고 + 캐릭터의 몸이 실제로 그 동작을 해냈을 때
 * (공중에서 두 줄을 건넘 / 발로 줄을 눌렀음 / 발에 줄이 걸렸음 / 건 채로 돌았음 / 줄을 놓고 착지).
 * 실수하면 탈락 없이 같은 높이에서 다시 한다.
 */
import type { AnimState } from './animation'
import type { PlayRecord } from './dialogue'

export type Move = 'cross' | 'step' | 'hook' | 'turn' | 'release'
export type PressAction = 'jump' | 'step' | 'hook' | 'turn'

/** 오리지널 구호. 한 줄 = 한 박자 = 한 동작 */
export const ROUND: readonly { move: Move; chant: string }[] = [
  { move: 'cross', chant: '폴짝 넘고' },
  { move: 'step', chant: '꾹 밟고' },
  { move: 'cross', chant: '다시 폴짝' },
  { move: 'hook', chant: '살짝 걸고' },
  { move: 'turn', chant: '빙그르르' },
  { move: 'release', chant: '사뿐 착지' },
]
export const COUNT_IN = ['하나', '둘', '셋', '넷'] as const
/** 한 박자 길이 (게임 시간, 초) */
export const BEAT = 1.1

export const KEY_OF: Record<Move, PressAction> = { cross: 'jump', step: 'step', hook: 'hook', turn: 'turn', release: 'jump' }

export const LEVELS = [
  { label: '발목', height: 0.12 },
  { label: '종아리', height: 0.26 },
  { label: '무릎', height: 0.4 },
] as const

/** 공터의 고무줄 위치 (월드 좌표). 두 가닥은 z = ±halfGap, 놀이하는 자리는 z = ±spotZ */
export const BAND = { x: 16, z: 0, holderX: 2.25, halfGap: 0.2, spotZ: 0.55 } as const
export type BandGeometry = { halfGap: number }

export interface BandObs {
  time: number
  /** 고무줄 중심 기준 좌표. 줄은 x축 방향, 두 가닥은 z=±halfGap */
  z: number
  grounded: boolean
  depression: number
  anim: AnimState
  hooked: boolean
  hookedYaw: number
  /** 가장 최근에 누른 동작 키 */
  press: { action: PressAction; time: number } | null
}

export type MissReason = 'wrong' | 'late' | 'body'

export type Phase =
  /** t0부터 넷까지 세고, 그다음 박자마다 ROUND 동작 */
  | { kind: 'play'; t0: number; cursor: number; pressedAt: number | null }
  | { kind: 'rest'; until: number; after: 'retry' | 'next' }
  | { kind: 'done' }

export interface BandState {
  level: number
  /** 끝까지 해낸 가장 높은 단계 (-1: 아직 없음) */
  best: number
  misses: number
  phase: Phase
  message: string
  /** 줄 건너기 추적 */
  side: -1 | 0 | 1
  crossing: { from: -1 | 1; airborne: boolean } | null
  lastCross: { time: number; airborne: boolean } | null
  lastLand: number
  wasGrounded: boolean
  handledPress: number
}

export type BandEvent = { kind: 'miss'; reason: MissReason } | { kind: 'levelUp'; level: number } | { kind: 'finished' } | { kind: 'restart' }

export function initBand(time: number): BandState {
  return {
    level: 0,
    best: -1,
    misses: 0,
    phase: { kind: 'play', t0: time + 0.6, cursor: 0, pressedAt: null },
    message: '넷까지 세고 시작해요',
    side: 0,
    crossing: null,
    lastCross: null,
    lastLand: -1,
    wasGrounded: true,
    handledPress: time,
  }
}

/** 동작 i의 박자 시각 */
export const beatTime = (t0: number, i: number) => t0 + (COUNT_IN.length + i) * BEAT

const PRESS_EARLY = 0.45 * BEAT
const PRESS_LATE = 0.45 * BEAT
const BODY_DEADLINE = 1.0 * BEAT

const MISS_TEXT: Record<MissReason, string> = {
  wrong: '앗, 다른 동작이었어. 괜찮아, 다시!',
  late: '박자를 놓쳤네. 괜찮아, 다시 해 보자.',
  body: '몸이 줄에 안 맞았어. 괜찮아, 다시!',
}

function achieved(move: Move, s: BandState, o: BandObs, pressedAt: number): boolean {
  switch (move) {
    case 'cross':
      return !!s.lastCross && s.lastCross.time >= pressedAt && s.lastCross.airborne
    case 'step':
      return o.anim === 'step' && o.depression >= 0.04
    case 'hook':
      return o.hooked
    case 'turn':
      return o.hooked && o.hookedYaw >= 2.6
    case 'release':
      return !o.hooked && s.lastLand > pressedAt + 0.1
  }
}

export function updateBand(prev: BandState, o: BandObs, g: BandGeometry): { state: BandState; events: BandEvent[] } {
  const s: BandState = { ...prev }
  const events: BandEvent[] = []

  // 몸의 움직임 추적: 줄 건너기, 착지
  const margin = 0.12
  const side: -1 | 0 | 1 = o.z < -g.halfGap - margin ? -1 : o.z > g.halfGap + margin ? 1 : 0
  if (side === 0 && s.side !== 0 && !s.crossing) s.crossing = { from: s.side, airborne: !o.grounded }
  if (s.crossing && side === 0 && o.grounded) s.crossing = { ...s.crossing, airborne: false }
  if (s.crossing && side !== 0) {
    if (side === -s.crossing.from) s.lastCross = { time: o.time, airborne: s.crossing.airborne }
    s.crossing = null
  }
  if (side !== 0) s.side = side
  if (o.grounded && !s.wasGrounded) s.lastLand = o.time
  s.wasGrounded = o.grounded

  const ph = s.phase
  if (ph.kind === 'rest') {
    if (o.time >= ph.until) {
      if (ph.after === 'next') s.level += 1
      s.phase = { kind: 'play', t0: o.time, cursor: 0, pressedAt: null }
      s.handledPress = o.time
      s.message = `${LEVELS[s.level].label} 높이, 넷까지 세고 시작!`
      events.push({ kind: 'restart' })
    }
    return { state: s, events }
  }
  if (ph.kind === 'done') return { state: s, events }

  const miss = (reason: MissReason) => {
    s.misses += 1
    s.message = MISS_TEXT[reason]
    s.phase = { kind: 'rest', until: o.time + 2 * BEAT, after: 'retry' }
    events.push({ kind: 'miss', reason })
  }

  const { move } = ROUND[ph.cursor]
  const B = beatTime(ph.t0, ph.cursor)
  let pressedAt = ph.pressedAt

  // 이번 박자를 이미 누른 뒤의 추가 입력은 무시한다 (동작이 끝나기를 기다리는 중)
  if (o.press && o.press.time > s.handledPress && pressedAt === null) {
    s.handledPress = o.press.time
    if (o.press.time < B - PRESS_EARLY || o.press.action !== KEY_OF[move]) {
      miss('wrong')
      return { state: s, events }
    }
    pressedAt = o.press.time
  }

  if (pressedAt === null) {
    if (o.time > B + PRESS_LATE) miss('late')
    else s.phase = { ...ph, pressedAt }
    return { state: s, events }
  }

  if (achieved(move, s, o, pressedAt)) {
    const cursor = ph.cursor + 1
    if (cursor < ROUND.length) {
      s.phase = { ...ph, cursor, pressedAt: null }
    } else {
      s.best = Math.max(s.best, s.level)
      if (s.level + 1 < LEVELS.length) {
        s.message = `해냈다! 줄이 ${LEVELS[s.level + 1].label}로 올라가요`
        s.phase = { kind: 'rest', until: o.time + 2 * BEAT, after: 'next' }
        events.push({ kind: 'levelUp', level: s.level + 1 })
      } else {
        s.message = `${LEVELS[s.level].label}까지 끝까지 해냈어!`
        s.phase = { kind: 'done' }
        events.push({ kind: 'finished' })
      }
    }
  } else if (o.time > B + BODY_DEADLINE) miss('body')
  else s.phase = { ...ph, pressedAt }
  return { state: s, events }
}

/** 화면에 보일 지금 박자 정보 */
export function beatView(s: BandState, time: number): { label: string; key: PressAction | null; index: number } {
  const ph = s.phase
  if (ph.kind !== 'play') return { label: '', key: null, index: -1 }
  const n = Math.floor((time - ph.t0) / BEAT + 0.5)
  if (n < COUNT_IN.length) return { label: n >= 0 ? COUNT_IN[n] : '', key: null, index: -1 }
  const i = Math.max(ph.cursor, n - COUNT_IN.length)
  const r = ROUND[Math.min(i, ROUND.length - 1)]
  return { label: r.chant, key: KEY_OF[r.move], index: Math.min(i, ROUND.length - 1) }
}

export const playRecord = (s: BandState): PlayRecord => ({ bestLabel: s.best >= 0 ? LEVELS[s.best].label : null, misses: s.misses })
