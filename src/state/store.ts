import { create } from 'zustand'
import { answer, startDialogue, recordLine, type DialogueState, type PlayRecord } from '../game/dialogue'
import { BAND, initBand, playRecord, type PressAction } from '../game/rubberBand'
import { addMemoryNote, deleteMemoryNote, loadMemories, loadRoom, saveRoom, RUBBER_BAND_BOX, type ObjectMemory, type PlacedProp } from '../services/storage'
import { runtime } from './runtime'

export type SceneId = 'title' | 'alley' | 'room'
export type Spawn = 'band' | 'start' | 'fromRoom'
export type Panel = null | 'decorate' | 'memoryBox' | 'info'

/** 기기에 따라 자동으로 정한다 (설정 화면 없음) */
const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
/** 주소 끝에 ?lite 를 붙이면 그림자를 끈 가벼운 화질 (느린 PC·자동 테스트용) */
const LITE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('lite')
export const DEVICE = { touch: COARSE, lowGfx: COARSE || LITE }

/** 고무줄놀이 중 화면에 보이는 것 (매 프레임 판정 상태는 runtime.bandSim 한 곳에 있다) */
export interface BandView {
  level: number
  best: number
  /** 지금 박자의 구호 (하나·둘… 또는 '폴짝 넘고') */
  beat: string
  key: PressAction | null
  /** 지금 동작 번호 0..5, 세는 중이면 -1 */
  index: number
  message: string
  done: boolean
}

interface UiState {
  scene: SceneId
  spawn: Spawn
  nearby: { id: string; label: string } | null
  subtitle: string | null
  panel: Panel
  band: BandView | null
  dialogue: DialogueState | null
  memories: Record<string, ObjectMemory>
  /** 대화 저장 직후, 방 상자를 열면 새 문장이 반짝이도록 */
  lastSavedNoteId: string | null
  room: PlacedProp[]
  placing: { propId: string; moveId?: string } | null
  selected: string | null

  load(): Promise<void>
  go(scene: SceneId, spawn?: Spawn, panel?: Panel): void
  setNearby(n: UiState['nearby']): void
  say(text: string | null): void
  openPanel(p: Panel): void
  startBand(): void
  showBand(v: BandView): void
  endBand(): void
  openDialogue(record: PlayRecord): void
  answerDialogue(input: { value?: string; text?: string }): Promise<void>
  closeDialogue(): void
  addNote(objectId: string, text: string): Promise<void>
  removeNote(objectId: string, noteId: string): Promise<void>
  beginPlace(propId: string, moveId?: string): void
  place(x: number, z: number): void
  select(id: string | null): void
  rotateSelected(delta: number): void
  removeSelected(): void
}

let subtitleTimer: ReturnType<typeof setTimeout> | undefined

/** 고무줄 앞 놀이 자리 (현재 서 있는 쪽) */
export const bandSpot = (z: number) => {
  const side = z > BAND.z ? 1 : -1
  return { x: BAND.x, z: BAND.z + side * BAND.spotZ, yaw: side > 0 ? Math.PI : 0 }
}

function beginBand(set: (p: Partial<UiState>) => void) {
  runtime.bandSim = initBand(runtime.time)
  set({ band: { level: 0, best: -1, beat: '', key: null, index: -1, message: runtime.bandSim.message, done: false } })
}

export const useStore = create<UiState>((set, get) => ({
  scene: 'title',
  spawn: 'band',
  nearby: null,
  subtitle: null,
  panel: null,
  band: null,
  dialogue: null,
  memories: {},
  lastSavedNoteId: null,
  room: [],
  placing: null,
  selected: null,

  async load() {
    const [memories, room] = await Promise.all([loadMemories(), loadRoom()])
    set({ memories, room })
  },
  /** spawn 'band'이면 고무줄 앞에 서서 바로 놀이를 시작한다 */
  go(scene, spawn = 'start', panel = null) {
    runtime.bandSim = null
    runtime.goto = null
    set({ scene, spawn, nearby: null, panel, band: null, placing: null, selected: null })
    if (scene === 'alley' && spawn === 'band') beginBand(set)
  },
  setNearby(n) {
    if (get().nearby?.id !== n?.id) set({ nearby: n })
  },
  say(text) {
    clearTimeout(subtitleTimer)
    set({ subtitle: text })
    if (text) subtitleTimer = setTimeout(() => set({ subtitle: null }), 5200)
  },
  openPanel(panel) {
    set({ panel })
  },
  startBand() {
    beginBand(set)
    runtime.goto = bandSpot(runtime.player.z)
  },
  showBand(band) {
    set({ band })
  },
  endBand() {
    const sim = runtime.bandSim
    runtime.bandSim = null
    runtime.goto = null
    set({ band: null })
    if (sim && sim.best >= 0 && !get().dialogue) get().openDialogue(playRecord(sim))
  },
  openDialogue(record) {
    set({ dialogue: startDialogue(record) })
  },
  async answerDialogue(input) {
    const d = get().dialogue
    if (!d) return
    const next = answer(d, input)
    set({ dialogue: next })
    if (next.saveRequested && !d.saveRequested && next.words) {
      const memories = await addMemoryNote(RUBBER_BAND_BOX, { text: next.words, source: 'dialogue', alsoForMe: next.alsoForMe, context: recordLine(next.record) })
      const notes = memories[RUBBER_BAND_BOX].notes
      set({ memories, lastSavedNoteId: notes[notes.length - 1].id })
    }
  },
  closeDialogue() {
    set({ dialogue: null })
  },
  async addNote(objectId, text) {
    set({ memories: await addMemoryNote(objectId, { text, source: 'manual', alsoForMe: null }) })
  },
  async removeNote(objectId, noteId) {
    set({ memories: await deleteMemoryNote(objectId, noteId) })
  },
  beginPlace(propId, moveId) {
    set({ placing: { propId, moveId }, selected: null })
  },
  place(x, z) {
    const pl = get().placing
    if (!pl) return
    const room = pl.moveId
      ? get().room.map((p) => (p.id === pl.moveId ? { ...p, x, z } : p))
      : [...get().room, { id: crypto.randomUUID(), propId: pl.propId, x, z, rotY: 0 }]
    set({ room, placing: null, selected: pl.moveId ?? room[room.length - 1].id })
    void saveRoom(room)
  },
  select(selected) {
    set({ selected, placing: null })
  },
  rotateSelected(delta) {
    const id = get().selected
    const room = get().room.map((p) => (p.id === id ? { ...p, rotY: p.rotY + delta } : p))
    set({ room })
    void saveRoom(room)
  },
  removeSelected() {
    const id = get().selected
    const room = get().room.filter((p) => p.id !== id)
    set({ room, selected: null })
    void saveRoom(room)
  },
}))
