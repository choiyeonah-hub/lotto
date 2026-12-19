/**
 * RubberBandGame — 공터의 고무줄놀이 장면.
 * NPC 줄잡이 2명의 발목에 실제로 걸린 탄성 고무줄 두 가닥(Verlet)을 시뮬레이션하고,
 * 플레이어 발과의 접촉·걸기에 따라 줄이 눌리고 당겨지고 복원된다.
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { poseFor, REST_POSE, type Pose } from '../game/animation'
import { createRope, maxDepression, maxDisplacement, setAnchors, stepRope, type Rope, type V3 } from '../game/rope'
import { BAND, BEAT, LEVELS, beatView, playRecord, updateBand, type BandState } from '../game/rubberBand'
import { runtime } from '../state/runtime'
import { tick } from '../state/sound'
import { bandSpot, useStore, type BandView } from '../state/store'
import { CharacterRig, type Look } from './CharacterRig'
import { Label } from './Label'


const LOOKS: Look[] = [
  { shirt: '#e98aa6', pants: '#b0324f', skin: '#f3cdb0', hair: '#24170f', shoes: '#f5f5f5', pigtails: true, skirt: true },
  { shirt: '#5c9b5a', shirt2: '#f0ead8', pants: '#3b3b44', skin: '#e9bf9b', hair: '#1d1410', shoes: '#2d5aa0' },
]

let cheerUntil = 0

function Holder({ index, anchors }: { index: 0 | 1; anchors: React.MutableRefObject<V3[][]> }) {
  const sign = index === 0 ? -1 : 1
  const t = useRef(index * 1.7)
  const pose = (dt: number): Pose => {
    t.current += dt
    if (performance.now() < cheerUntil) return poseFor('wave', { t: (t.current % 1.4) / 1.4, phase: 0, speed: 0, ik: null })
    const o = { ...REST_POSE }
    const lean = Math.min(0.18, runtime.band.displacement * 0.35)
    // 다리를 벌려 고무줄을 버티고, 허리에 손
    o.lThighZ = 0.24
    o.rThighZ = -0.24
    o.lKnee = o.rKnee = 0.08 + lean * 0.6
    o.hipY = -0.01 - lean * 0.05
    // 놀이 중에는 박자에 맞춰 몸을 들썩인다 (구호를 같이 부르는 줄잡이)
    const sim = runtime.bandSim
    const bob = sim?.phase.kind === 'play' ? Math.abs(Math.sin((Math.PI * (runtime.time - sim.phase.t0)) / BEAT)) : 0
    o.hipY -= 0.03 * bob
    o.spine = 0.03 * Math.sin(t.current * 1.3) - lean + 0.06 * bob
    o.neck = 0.1
    o.lShoulderZ = o.rShoulderZ = 0.55
    o.lShoulder = o.rShoulder = -0.25
    o.lElbow = o.rElbow = 1.5
    return o
  }
  return (
    <group position={[BAND.x + sign * BAND.holderX, 0, BAND.z]} rotation={[0, -sign * (Math.PI / 2), 0]}>
      <CharacterRig
        look={LOOKS[index]}
        pose={pose}
        onFeet={(l, r) => {
          const a = [l, r].sort((p, q) => p.z - q.z)
          anchors.current[index] = a.map((p) => ({ x: p.x, y: 0, z: p.z }))
        }}
      />
      <Label text="NPC 친구 · 줄잡이" position={[0, 1.55, 0]} height={0.14} />
    </group>
  )
}

function Strand({ rope }: { rope: Rope }) {
  const mesh = useRef<THREE.Mesh>(null)
  const pts = useMemo(() => rope.pos.map(() => new THREE.Vector3()), [rope])
  const curve = useMemo(() => new THREE.CatmullRomCurve3(pts), [pts])
  useFrame(() => {
    rope.pos.forEach((p, i) => pts[i].set(p.x, p.y, p.z))
    const m = mesh.current!
    m.geometry.dispose()
    m.geometry = new THREE.TubeGeometry(curve, 64, 0.011, 6)
  }, -0.5)
  return (
    <mesh ref={mesh} castShadow name="rubber-band">
      <bufferGeometry />
      <meshStandardMaterial color="#f2c230" roughness={0.45} emissive="#5a3c00" emissiveIntensity={0.25} />
    </mesh>
  )
}

let lastBeat = -1
/** 박자가 바뀔 때마다 '똑' (세는 박자는 작게, 동작 박자는 크게) */
function playBeatSound(s: BandState) {
  if (s.phase.kind !== 'play') return
  const n = Math.floor((runtime.time - s.phase.t0) / BEAT)
  if (n !== lastBeat && n >= 0 && n < 10) tick(n >= 4)
  lastBeat = n
}

const toView = (s: BandState): BandView => {
  const b = beatView(s, runtime.time)
  return { level: s.level, best: s.best, beat: b.label, key: b.key, index: b.index, message: s.message, done: s.phase.kind === 'done' }
}
const sameView = (a: BandView, b: BandView) =>
  a.level === b.level && a.best === b.best && a.beat === b.beat && a.key === b.key && a.index === b.index && a.message === b.message && a.done === b.done

export function RubberBandField() {
  const anchors = useRef<V3[][]>([])
  const ropes = useMemo(() => {
    const x0 = BAND.x - BAND.holderX
    const x1 = BAND.x + BAND.holderX
    return [-1, 1].map((s) => createRope({ x: x0, y: 0.12, z: BAND.z + s * BAND.halfGap }, { x: x1, y: 0.12, z: BAND.z + s * BAND.halfGap }))
  }, [])

  useEffect(() => {
    runtime.ropes = ropes
    return () => {
      runtime.ropes = []
      runtime.hook = null
    }
  }, [ropes])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const st = useStore.getState()
    const height = LEVELS[runtime.bandSim?.level ?? 0].height
    runtime.ropeHeight = height
    const [A, B] = anchors.current
    ropes.forEach((rope, s) => {
      if (A && B) setAnchors(rope, { ...A[s], y: height }, { ...B[s], y: height })
      const hook = runtime.hook && runtime.hook.strand === s ? { index: runtime.hook.index, target: runtime.feet[1] } : null
      // 낮은 프레임레이트에서도 안정적이도록 2회 나눠 적분
      stepRope(rope, dt / 2, runtime.feet, hook)
      stepRope(rope, dt / 2, runtime.feet, hook)
    })
    runtime.band.depression = Math.max(...ropes.map(maxDepression))
    runtime.band.displacement = Math.max(...ropes.map(maxDisplacement))

    const sim = runtime.bandSim
    if (!sim || !st.band) return
    const p = runtime.player
    const { state, events } = updateBand(
      sim,
      {
        time: runtime.time,
        z: p.z - BAND.z,
        grounded: p.grounded,
        depression: runtime.band.depression,
        anim: p.anim,
        hooked: p.hooked,
        hookedYaw: p.hookedYaw,
        press: runtime.lastPress,
      },
      BAND,
    )
    runtime.bandSim = state
    playBeatSound(state)
    const view = toView(state)
    if (!sameView(view, st.band)) st.showBand(view)
    for (const e of events) {
      switch (e.kind) {
        case 'miss':
          // 가볍게 균형을 잡고, 줄을 놓고, 제자리로 돌아간다
          p.hooked = false
          runtime.hook = null
          if (!p.action) {
            p.action = 'land'
            p.actionT = 0
          }
          break
        case 'restart':
          runtime.goto = bandSpot(p.z)
          break
        case 'levelUp':
          cheerUntil = performance.now() + 1500
          break
        case 'finished':
          cheerUntil = performance.now() + 2200
          st.say('친구들: 우와, 무릎까지 해냈다! 같이 놀아서 좋았어.')
          setTimeout(() => {
            const u = useStore.getState()
            u.showBand({ ...view, done: true })
            if (!u.dialogue) u.openDialogue(playRecord(state))
          }, 1600)
          break
        default:
          e satisfies never
      }
    }
  }, -1)

  return (
    <group>
      <Holder index={0} anchors={anchors} />
      <Holder index={1} anchors={anchors} />
      {ropes.map((r, i) => (
        <Strand key={i} rope={r} />
      ))}
    </group>
  )
}
