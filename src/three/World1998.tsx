/**
 * World1998 — 3D 캔버스, 노을 하늘·조명·안개, 장면 전환(골목 ↔ 방), 상호작용 구역.
 */
import { Sky } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { clearInput } from '../state/input'
import { runtime } from '../state/runtime'
import { DEVICE, useStore } from '../state/store'
import { ALLEY_ZONES, Alley, SPAWN } from './Alley'
import { CameraController } from './CameraController'
import { Player } from './PlayerController'
import { ROOM_SPAWN, ROOM_ZONES, Room } from './Room'

const SUN: THREE.Vector3Tuple = [-60, 9, -25]

function Lighting({ indoor }: { indoor: boolean }) {
  const light = useRef<THREE.DirectionalLight>(null)
  const target = useMemo(() => new THREE.Object3D(), [])
  const offset = useMemo(() => new THREE.Vector3(...SUN).normalize().multiplyScalar(25), [])
  useFrame(() => {
    const l = light.current
    if (!l) return
    const p = runtime.player
    l.position.set(p.x + offset.x, offset.y, p.z + offset.z)
    target.position.set(p.x, 0, p.z)
    l.target = target
    target.updateMatrixWorld()
  })
  return (
    <>
      <Sky sunPosition={SUN} turbidity={6} rayleigh={2.6} mieCoefficient={0.006} mieDirectionalG={0.85} />
      <fog attach="fog" args={['#e7b48f', indoor ? 20 : 18, indoor ? 60 : 75]} />
      <hemisphereLight args={['#ffd7b0', '#5b4a3a', indoor ? 0.45 : 0.75]} />
      {!indoor && (
        <directionalLight
          ref={light}
          color="#ffb36b"
          intensity={2.3}
          castShadow={!DEVICE.lowGfx}
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-16}
          shadow-camera-right={16}
          shadow-camera-top={16}
          shadow-camera-bottom={-16}
          shadow-camera-far={70}
          shadow-bias={-0.0004}
          shadow-normalBias={0.03}
        />
      )}
    </>
  )
}

/** 가까운 상호작용 지점(E/버튼)을 실제 동작으로 연결한다. */
function interact() {
  const s = useStore.getState()
  if (!s.nearby || s.dialogue) return
  switch (s.nearby.id) {
    case 'home':
      return s.go('room')
    case 'shop':
      return s.say('희망문방구: 아직 문을 열 준비 중이에요.')
    case 'band':
      return s.startBand()
    case 'door':
      return s.go('alley', 'fromRoom')
    case 'box':
      return s.openPanel('memoryBox')
  }
}

function Zones({ room }: { room: boolean }) {
  useFrame(() => {
    const st = useStore.getState()
    const zones = room ? ROOM_ZONES : ALLEY_ZONES
    const p = runtime.player
    let best: (typeof zones)[number] | null = null
    let bd = Infinity
    for (const z of zones) {
      if (z.id === 'band' && st.band) continue
      const d = Math.hypot(p.x - z.x, p.z - z.z)
      if (d < z.r && d < bd) {
        bd = d
        best = z
      }
    }
    st.setNearby(best ? { id: best.id, label: best.label } : null)
  })
  return null
}

function SceneContent() {
  const scene = useStore((s) => s.scene)
  const spawn = useStore((s) => s.spawn)
  const room = scene === 'room'

  useLayoutEffect(() => {
    clearInput()
    const p = runtime.player
    const sp = room ? ROOM_SPAWN : SPAWN[spawn]
    Object.assign(p, { x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, vx: 0, vy: 0, vz: 0, grounded: true, action: null, hooked: false, sitting: false, speed: 0 })
    runtime.hook = null
    runtime.camera.yaw = sp.yaw
    runtime.camera.pitch = room ? 0.72 : 0.38
    runtime.camera.dist = room ? 2.4 : 4.2
  }, [room, spawn])

  return (
    <>
      <Lighting indoor={room} />
      {scene !== 'title' && <Zones room={room} />}
      {room ? <Room /> : <Alley />}
      {scene !== 'title' && <Player onInteract={interact} />}
      {room ? <CameraController minDist={1.3} maxDist={3.4} /> : <CameraController title={scene === 'title'} />}
    </>
  )
}

export function World1998() {
  return (
    <Canvas
      shadows={DEVICE.lowGfx ? false : 'soft'}
      dpr={DEVICE.lowGfx ? 1 : [1, 2]}
      camera={{ fov: 55, near: 0.05, far: 250, position: [0, 3, 6] }}
      gl={{ antialias: !DEVICE.lowGfx, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
    >
      <SceneContent />
    </Canvas>
  )
}
