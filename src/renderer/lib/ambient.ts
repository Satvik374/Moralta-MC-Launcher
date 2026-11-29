/** Procedural ambient pad so the launcher has background music without shipping audio files. */
let context: AudioContext | null = null
let master: GainNode | null = null
let timer: number | null = null

const chords = [
  [130.81, 196.0, 261.63, 329.63],
  [116.54, 174.61, 233.08, 293.66],
  [98.0, 146.83, 196.0, 246.94],
  [110.0, 164.81, 220.0, 277.18]
]

export function startAmbient(): void {
  if (context) {
    void context.resume()
    return
  }
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  context = new Ctor()
  master = context.createGain()
  master.gain.value = 0
  master.connect(context.destination)

  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1400
  filter.Q.value = 0.6
  filter.connect(master)

  const playChord = (frequencies: number[]): void => {
    if (!context || !master) return
    const now = context.currentTime
    frequencies.forEach((frequency, index) => {
      const oscillator = context!.createOscillator()
      const gain = context!.createGain()
      oscillator.type = index === 0 ? 'sine' : 'triangle'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.06 / frequencies.length, now + 3)
      oscillator.connect(gain)
      gain.connect(filter)
      oscillator.start(now)
      oscillator.stop(now + 14)
    })
  }

  let index = 0
  playChord(chords[0])
  timer = window.setInterval(() => {
    index = (index + 1) % chords.length
    playChord(chords[index])
  }, 12000)

  master.gain.linearRampToValueAtTime(0.5, context.currentTime + 4)
}

export function stopAmbient(): void {
  if (timer !== null) {
    window.clearInterval(timer)
    timer = null
  }
  if (master && context) {
    master.gain.linearRampToValueAtTime(0, context.currentTime + 1)
  }
  const ctx = context
  context = null
  master = null
  window.setTimeout(() => {
    void ctx?.close()
  }, 1500)
}
