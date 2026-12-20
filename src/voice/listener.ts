/**
 * Listens through the browser's own speech recognition (Web Speech API) and keeps listening through
 * thinking pauses. It stops only after a stretch of silence, six seconds by default, or when told to.
 *
 * Browsers end a recognition session on their own after a short silence, Safari sooner than Chrome.
 * When that happens and the silence is still shorter than the limit, a new session starts and the
 * text so far is kept, so the speaker never sees it stop mid-thought.
 *
 * Chrome sends the audio to Google's servers to transcribe. Safari, on iPhone and Mac, uses Apple's.
 * Firefox has no speech recognition, so `isSupported` is false there and the panel offers typing instead.
 */

/** The slice of SpeechRecognition this uses. Typed here because TypeScript's DOM types do not include it. */
export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: RecognitionResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

export interface RecognitionResultEvent {
  resultIndex: number
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

export type RecognitionConstructor = new () => Recognition

export function recognitionConstructor(): RecognitionConstructor | null {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const isSupported = () => recognitionConstructor() !== null

/** How long the speaker may stay quiet before listening ends. */
export const SILENCE_LIMIT_MS = 6000

export interface ListenerUpdate {
  /** Settled text so far. */
  final: string
  /** Words still being recognised. They may change. */
  interim: string
  /** Milliseconds since anything was last heard. */
  silentMs: number
}

export type ListenerError = 'blocked' | 'no-microphone' | 'network' | 'unsupported' | 'other'

export interface ListenerOptions {
  onUpdate: (u: ListenerUpdate) => void
  /** Called once, with everything heard. */
  onDone: (text: string) => void
  onError: (kind: ListenerError, detail: string) => void
  silenceLimitMs?: number
  lang?: string
  Recognition?: RecognitionConstructor
  now?: () => number
  setInterval?: (fn: () => void, ms: number) => unknown
  clearInterval?: (id: unknown) => void
}

export interface Listener {
  start(): void
  /** Ends listening and hands over the text, as if the silence limit had passed. */
  finish(): void
  /** Ends listening and drops the text. */
  cancel(): void
}

const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(' ')

export function createListener(o: ListenerOptions): Listener {
  const Ctor = o.Recognition ?? recognitionConstructor()
  const limit = o.silenceLimitMs ?? SILENCE_LIMIT_MS
  const now = o.now ?? (() => Date.now())
  const setTick = o.setInterval ?? ((fn: () => void, ms: number) => globalThis.setInterval(fn, ms))
  const clearTick = o.clearInterval ?? ((id: unknown) => globalThis.clearInterval(id as ReturnType<typeof globalThis.setInterval>))

  /** Text from sessions that already ended. */
  let kept = ''
  /** The current session's settled and pending text. */
  let sessionFinal = ''
  let interim = ''
  let lastHeard = 0
  let state: 'idle' | 'listening' | 'finishing' | 'done' = 'idle'
  let rec: Recognition | null = null
  let tick: unknown = null

  const report = () => o.onUpdate({ final: join(kept, sessionFinal), interim, silentMs: Math.max(0, now() - lastHeard) })

  const finishWith = () => {
    if (state === 'done') return
    state = 'done'
    if (tick !== null) clearTick(tick)
    tick = null
    // Words still pending when listening ends are kept: the speaker said them.
    o.onDone(join(join(kept, sessionFinal), interim))
  }

  const fail = (kind: ListenerError, detail: string) => {
    if (state === 'done') return
    state = 'done'
    if (tick !== null) clearTick(tick)
    tick = null
    rec?.abort()
    o.onError(kind, detail)
  }

  const open = () => {
    if (!Ctor) return fail('unsupported', 'This browser has no speech recognition.')
    const r = new Ctor()
    rec = r
    r.lang = o.lang ?? 'en-US'
    r.continuous = true
    r.interimResults = true
    sessionFinal = ''
    interim = ''
    r.onresult = (e) => {
      // Rebuilt from the whole list each time: Safari repeats earlier results, so adding them up would double words.
      let fin = ''
      let pend = ''
      for (let i = 0; i < e.results.length; i++) {
        const piece = e.results[i][0].transcript
        if (e.results[i].isFinal) fin = join(fin, piece)
        else pend = join(pend, piece)
      }
      const changed = fin !== sessionFinal || pend !== interim
      sessionFinal = fin
      interim = pend
      if (changed) lastHeard = now()
      report()
    }
    r.onerror = (e) => {
      // Silence and our own stop are normal. The session ends and onend decides what happens next.
      if (e.error === 'no-speech' || e.error === 'aborted') return
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') return fail('blocked', e.error)
      if (e.error === 'audio-capture') return fail('no-microphone', e.error)
      if (e.error === 'network') return fail('network', e.error)
      fail('other', e.error)
    }
    r.onend = () => {
      if (state === 'done') return
      kept = join(join(kept, sessionFinal), interim)
      sessionFinal = ''
      interim = ''
      if (state === 'finishing') return finishWith()
      // The browser stopped by itself during a pause. Listen again until the silence limit says otherwise.
      open()
    }
    r.start()
  }

  return {
    start() {
      if (state !== 'idle') throw new Error('A listener starts once')
      state = 'listening'
      lastHeard = now()
      open()
      tick = setTick(() => {
        if (state !== 'listening') return
        report()
        if (now() - lastHeard >= limit) this.finish()
      }, 200)
    },
    finish() {
      if (state !== 'listening') return
      state = 'finishing'
      // stop() lets the browser settle the last words, then onend hands everything over.
      rec?.stop()
    },
    cancel() {
      if (state === 'done') return
      state = 'done'
      if (tick !== null) clearTick(tick)
      tick = null
      rec?.abort()
    },
  }
}
