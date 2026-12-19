/** 박자 소리: 코드로 합성한 나무 블록 '똑' 소리 (음원 파일 없음). 켜고 끄기는 이 기기에 기억한다. */
const KEY = 'by1998.sound'
let ctx: AudioContext | null = null

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* 저장할 수 없으면 이번에만 적용 */
  }
}

/** 브라우저는 사용자의 첫 클릭 뒤에만 소리를 허락한다 */
export function unlockAudio() {
  if (!ctx && typeof AudioContext !== 'undefined') ctx = new AudioContext()
  void ctx?.resume()
}

export function tick(accent: boolean) {
  if (!ctx || !soundOn()) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(accent ? 880 : 620, t)
  osc.frequency.exponentialRampToValueAtTime(accent ? 440 : 320, t + 0.08)
  gain.gain.setValueAtTime(accent ? 0.12 : 0.07, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.13)
}
