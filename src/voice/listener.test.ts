import { describe, expect, it } from 'vitest'
import { type Recognition, type RecognitionResultEvent, createListener } from './listener'

/** A stand-in for the browser's recogniser that the test drives by hand. */
class FakeRecognition implements Recognition {
  static made: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  onresult: ((e: RecognitionResultEvent) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  onstart: (() => void) | null = null
  started = false
  stopped = false
  results: { isFinal: boolean; 0: { transcript: string } }[] = []
  constructor() {
    FakeRecognition.made.push(this)
  }
  start() {
    this.started = true
  }
  stop() {
    this.stopped = true
    this.onend?.()
  }
  abort() {
    this.stopped = true
  }
  say(text: string, isFinal: boolean) {
    const last = this.results[this.results.length - 1]
    if (last && !last.isFinal) this.results[this.results.length - 1] = { isFinal, 0: { transcript: text } }
    else this.results.push({ isFinal, 0: { transcript: text } })
    this.onresult?.({ resultIndex: 0, results: this.results })
  }
  /** The browser ends the session on its own, as Safari does after a short pause. */
  endByItself() {
    this.onend?.()
  }
}

function setup(limit = 6000) {
  FakeRecognition.made = []
  let clock = 0
  let tick: (() => void) | null = null
  const done: string[] = []
  const errors: string[] = []
  const listener = createListener({
    Recognition: FakeRecognition,
    silenceLimitMs: limit,
    now: () => clock,
    setInterval: (fn) => {
      tick = fn
      return 1
    },
    clearInterval: () => {
      tick = null
    },
    onUpdate: () => {},
    onDone: (t) => done.push(t),
    onError: (k) => errors.push(k),
  })
  /** Moves the clock on in 200 ms steps, as the real interval would. */
  const wait = (ms: number) => {
    for (let t = 0; t < ms; t += 200) {
      clock += 200
      tick?.()
    }
  }
  const current = () => FakeRecognition.made[FakeRecognition.made.length - 1]
  return { listener, wait, done, errors, current }
}

describe('voice listener', () => {
  it('keeps listening through a pause just under six seconds', () => {
    const { listener, wait, done, current } = setup()
    listener.start()
    current().say('we started in Lisbon', true)
    wait(5800)
    expect(done).toEqual([])
    current().say('then took the train to Porto', true)
    wait(5800)
    expect(done).toEqual([])
  })

  it('stops after six seconds of silence and hands over everything heard', () => {
    const { listener, wait, done, current } = setup()
    listener.start()
    current().say('we started in Lisbon', true)
    wait(6200)
    expect(done).toEqual(['we started in Lisbon'])
  })

  it('starts again when the browser ends a session during a pause, and keeps the earlier words', () => {
    const { listener, wait, done, current } = setup()
    listener.start()
    current().say('um we started in Lisbon', true)
    wait(2000)
    current().endByItself()
    expect(current().started).toBe(true)
    current().say('and flew to Paris', true)
    listener.finish()
    expect(done).toEqual(['um we started in Lisbon and flew to Paris'])
  })

  it('keeps words still being recognised when listening ends', () => {
    const { listener, done, current } = setup()
    listener.start()
    current().say('then we drove to', true)
    current().say('Seville', false)
    listener.finish()
    expect(done).toEqual(['then we drove to Seville'])
  })

  it('does not double words when the browser repeats earlier results', () => {
    const { listener, done, current } = setup()
    listener.start()
    const r = current()
    r.say('Lisbon', true)
    r.say('to Porto', true)
    r.onresult?.({ resultIndex: 0, results: r.results })
    listener.finish()
    expect(done).toEqual(['Lisbon to Porto'])
  })

  it('reports a blocked microphone and does not hand over text', () => {
    const { listener, done, errors, current } = setup()
    listener.start()
    current().onerror?.({ error: 'not-allowed' })
    expect(errors).toEqual(['blocked'])
    expect(done).toEqual([])
  })

  it('treats the browser giving up on silence as a pause, not an error', () => {
    const { listener, errors, current } = setup()
    listener.start()
    current().onerror?.({ error: 'no-speech' })
    current().endByItself()
    expect(errors).toEqual([])
    expect(current().started).toBe(true)
  })

  it('drops everything on cancel', () => {
    const { listener, wait, done, current } = setup()
    listener.start()
    current().say('Lisbon', true)
    listener.cancel()
    wait(7000)
    expect(done).toEqual([])
  })
})
