import { describe, expect, it } from 'vitest'
import { resolveCircle, boxAt } from './collision'
import { createRope, stepRope, maxDepression, maxDisplacement, nearestPoint } from './rope'
import { solveLegIK, legFK, selectAnim, poseFor, HIP_HEIGHT, LEG } from './animation'
import { BAND, ROUND, beatTime, initBand, playRecord, updateBand, type BandEvent, type BandObs, type BandState, type PressAction } from './rubberBand'
import { startDialogue, answer, view, recordLine } from './dialogue'

describe('collision', () => {
  it('pushes a circle out of a box and keeps it in bounds', () => {
    const bounds = boxAt(0, 0, 10, 10)
    const r = resolveCircle(0.9, 0, 0.3, [boxAt(1.5, 0, 1, 1)], bounds)
    expect(r.x).toBeCloseTo(0.7, 5)
    const b = resolveCircle(20, 0, 0.3, [], bounds)
    expect(b.x).toBeCloseTo(4.7, 5)
  })
})

describe('rope simulation', () => {
  const a = { x: -1.8, y: 0.12, z: 0 }
  const b = { x: 1.8, y: 0.12, z: 0 }
  it('stays taut and straight with no contact', () => {
    const rope = createRope(a, b)
    for (let i = 0; i < 120; i++) stepRope(rope, 1 / 60, [], null)
    expect(maxDisplacement(rope)).toBeLessThan(0.02)
  })
  it('is pressed down by a foot coming from above, then springs back', () => {
    const rope = createRope(a, b)
    let y = 0.4
    for (let i = 0; i < 30; i++) {
      const prevY = y
      y = Math.max(0.05, y - 0.06) // 낮은 프레임레이트에서 크게 내려와도 뚫지 않아야 한다
      stepRope(rope, 1 / 15, [{ x: 0, y, z: 0, r: 0.09, prevY }], null)
    }
    expect(maxDepression(rope)).toBeGreaterThan(0.06)
    for (let i = 0; i < 200; i++) stepRope(rope, 1 / 60, [], null)
    expect(maxDepression(rope)).toBeLessThan(0.02)
  })
  it('follows a hooked foot and becomes stretched', () => {
    const rope = createRope(a, b)
    const { index } = nearestPoint(rope, { x: 0.2, y: 0.12, z: 0 })
    for (let i = 0; i < 60; i++) stepRope(rope, 1 / 60, [], { index, target: { x: 0.2, y: 0.25, z: 0.5 } })
    expect(rope.pos[index].z).toBeCloseTo(0.5, 3)
    expect(maxDisplacement(rope)).toBeGreaterThan(0.4)
  })
})

describe('leg IK / animation', () => {
  it('IK places the ankle where asked (FK round-trip)', () => {
    for (const [f, h] of [[0.3, 0.45], [0.15, 0.4], [0.4, 0.3]]) {
      const ik = solveLegIK(f, h)
      const fk = legFK(ik.thigh, ik.knee)
      expect(fk.f).toBeCloseTo(f, 4)
      expect(fk.h).toBeCloseTo(h, 4)
    }
    const straight = solveLegIK(0, LEG.thigh + LEG.shin)
    expect(straight.knee).toBeCloseTo(0, 1)
  })
  it('selects states from physical context', () => {
    const base = { grounded: true, vy: 0, speed: 0, action: null, hooked: false, sitting: false }
    expect(selectAnim(base)).toBe('idle')
    expect(selectAnim({ ...base, speed: 2 })).toBe('walk')
    expect(selectAnim({ ...base, grounded: false, vy: 2 })).toBe('jump')
    expect(selectAnim({ ...base, hooked: true })).toBe('hook')
    expect(selectAnim({ ...base, action: 'turn', hooked: true })).toBe('turn')
  })
  it('walk swings legs opposite; jump tucks feet up', () => {
    const w = poseFor('walk', { t: 0, phase: Math.PI / 2, speed: 2, ik: null })
    expect(Math.sign(w.lThigh)).toBe(-Math.sign(w.rThigh))
    const j = poseFor('jump', { t: 0, phase: 0, speed: 0, ik: null })
    expect(legFK(j.lThigh, j.lKnee).h).toBeLessThan(HIP_HEIGHT - LEG.ankle - 0.12)
  })
})

describe('rubber band rhythm judge', () => {
  /** 관찰값을 시간 순서대로 흘려 넣는 작은 시뮬레이터. 바뀐 값만 넘기면 나머지는 유지된다. */
  function sim() {
    let s: BandState = initBand(0)
    const ev: BandEvent[] = []
    let cur: BandObs = { time: 0, z: -BAND.spotZ, grounded: true, depression: 0, anim: 'idle', hooked: false, hookedYaw: 0, press: null }
    const at = (time: number, o: Partial<BandObs> = {}) => {
      cur = { ...cur, ...o, time }
      const r = updateBand(s, cur, { halfGap: BAND.halfGap })
      s = r.state
      ev.push(...r.events)
    }
    const wait = (until: number) => {
      for (let t = cur.time + 0.05; t < until; t += 0.05) at(t)
    }
    const press = (action: PressAction, time: number, o: Partial<BandObs> = {}) => at(time, { ...o, press: { action, time } })
    const t0 = () => {
      if (s.phase.kind !== 'play') throw new Error('not playing')
      return s.phase.t0
    }
    return { at, wait, press, t0, ev, get s() { return s }, get cur() { return cur } }
  }
  type Sim = ReturnType<typeof sim>

  /** 박자마다 맞는 키를 누르고 몸도 실제로 그 동작을 한다 */
  function perfectBeat(h: Sim, i: number) {
    const B = beatTime(h.t0(), i)
    h.wait(B)
    switch (ROUND[i].move) {
      case 'cross': {
        const side = h.cur.z < 0 ? -1 : 1
        h.press('jump', B)
        h.at(B + 0.1, { z: 0, grounded: false })
        h.at(B + 0.35, { z: -side * BAND.spotZ, grounded: true })
        break
      }
      case 'step':
        h.press('step', B)
        h.at(B + 0.1, { anim: 'step', depression: 0.08 })
        h.at(B + 0.3, { anim: 'idle', depression: 0 })
        break
      case 'hook':
        h.press('hook', B)
        h.at(B + 0.1, { hooked: true })
        break
      case 'turn':
        h.press('turn', B)
        h.at(B + 0.3, { hookedYaw: 3 })
        break
      case 'release':
        h.press('jump', B)
        h.at(B + 0.1, { hooked: false, hookedYaw: 0, grounded: false })
        h.at(B + 0.4, { grounded: true })
        break
    }
  }
  const restOver = (h: Sim) => {
    if (h.s.phase.kind !== 'rest') throw new Error('not resting')
    h.wait(h.s.phase.until + 0.1)
  }

  it('a full round on the beat raises the band, up to the knee', () => {
    const h = sim()
    for (let level = 0; level < 3; level++) {
      expect(h.s.level).toBe(level)
      for (let i = 0; i < ROUND.length; i++) perfectBeat(h, i)
      if (level < 2) restOver(h)
    }
    expect(h.ev.map((e) => e.kind)).toEqual(['levelUp', 'restart', 'levelUp', 'restart', 'finished'])
    expect(h.s.phase.kind).toBe('done')
    expect(playRecord(h.s)).toEqual({ bestLabel: '무릎', misses: 0 })
  })

  it('wrong key is a gentle miss, then a retry at the same height', () => {
    const h = sim()
    h.wait(beatTime(h.t0(), 0))
    h.press('step', h.cur.time + 0.05)
    expect(h.ev).toEqual([{ kind: 'miss', reason: 'wrong' }])
    restOver(h)
    expect(h.ev.at(-1)).toEqual({ kind: 'restart' })
    expect(h.s.level).toBe(0)
    expect(h.s.misses).toBe(1)
  })

  it('pressing too early counts as wrong', () => {
    const h = sim()
    h.press('jump', beatTime(h.t0(), 0) - 0.8)
    expect(h.ev).toEqual([{ kind: 'miss', reason: 'wrong' }])
  })

  it('not pressing on the beat is late', () => {
    const h = sim()
    h.wait(beatTime(h.t0(), 0) + 0.6)
    expect(h.ev).toEqual([{ kind: 'miss', reason: 'late' }])
  })

  it('walking through the band with the jump key is not a crossing jump', () => {
    const h = sim()
    const B = beatTime(h.t0(), 0)
    h.wait(B)
    h.press('jump', B)
    h.at(B + 0.2, { z: 0 })
    h.at(B + 0.4, { z: BAND.spotZ })
    h.wait(B + 1.2)
    expect(h.ev).toEqual([{ kind: 'miss', reason: 'body' }])
  })

  it('pressing J without actually pushing the rope down is not a step', () => {
    const h = sim()
    perfectBeat(h, 0)
    const B = beatTime(h.t0(), 1)
    h.wait(B)
    h.press('step', B)
    h.at(B + 0.1, { anim: 'step', depression: 0.005 })
    h.wait(B + 1.2)
    expect(h.ev).toEqual([{ kind: 'miss', reason: 'body' }])
  })
})

describe('local dialogue', () => {
  const knee = { bestLabel: '무릎', misses: 2 }
  it('opens with what actually happened in the play', () => {
    const v = view(startDialogue(knee))
    expect(v.ai).toContain('무릎')
    expect(recordLine(knee)).toBe('고무줄 무릎까지 넘은 날')
    expect(view(answer(startDialogue(knee), { value: 'fun' })).ai).toContain('2번')
  })
  it('walks the empathy → words → for-me → save path', () => {
    let s = startDialogue(knee)
    s = answer(s, { value: 'excluded' })
    expect(view(s).ai).toContain('같이 놀고 싶었겠구나')
    s = answer(s, { value: 'next' })
    s = answer(s, { text: '너도 함께 놀 자격이 있어. 잘 못해도 괜찮아.' })
    expect(s.words).toContain('자격')
    s = answer(s, { value: 'yes' })
    s = answer(s, { value: 'save' })
    expect(s.saveRequested).toBe(true)
    expect(s.alsoForMe).toBe(true)
    expect(view(s).ended).toBe(true)
  })
  it('routes crisis language to help resources, allows quiet exit or continuing', () => {
    const c = answer(startDialogue(knee), { text: '그냥 죽고 싶어' })
    expect(c.node).toBe('crisis')
    expect(answer(c, { value: '__continue' }).node).toBe('words')
    expect(view(answer(startDialogue(knee), { value: '__quit' })).ended).toBe(true)
  })
})
