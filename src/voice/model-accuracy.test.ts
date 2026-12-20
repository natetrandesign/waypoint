import { describe, expect, it } from 'vitest'
import { loadCities } from '../geo/places'
import { readModelTrip, resolveModelTrip } from './model'
import { type SimCase, scoreCase, spoken, summarize } from './score'
import tunedCases from './fixtures/sim-cases.json'
import tunedTranscripts from './fixtures/sim-transcripts.json'
import holdoutCases from './fixtures/holdout-cases.json'
import holdoutTranscripts from './fixtures/holdout-transcripts.json'
import claudeRun from './fixtures/model-claude-opus-5-5.json'

/*
  The same 20 trips as accuracy.test.ts, read by a language model instead of the rules.
  The answers were recorded once by scripts/voice_model_run.py and are replayed here, so this test
  makes no network calls. Every recorded answer must pass the schema check, or the test fails.
  The holdout set was never used to write or tune the prompt.
*/

type Recorded = { id: number; input: 'text' | 'audio'; output?: unknown; ms?: number; usd?: number; error?: string }
type Transcript = { id: number; transcript: string }

const runs: [string, { model: string; effort: string; results: Recorded[] }][] = [['claude-opus-5-5', claudeRun as never]]
const sets: [string, SimCase[], Transcript[]][] = [
  ['tuned', tunedCases as SimCase[], tunedTranscripts as Transcript[]],
  ['holdout', holdoutCases as SimCase[], holdoutTranscripts as Transcript[]],
]

describe.each(runs)('model reading, %s', (label, run) => {
  it.each(sets)('scores the %s set', async (name, cases, transcripts) => {
    const cities = await loadCities()
    const heard = new Map(transcripts.map((t) => [t.id, t.transcript]))
    for (const input of ['text', 'audio'] as const) {
      const scores = cases.map((c) => {
        const rec = run.results.find((r) => r.id === c.id && r.input === input)
        if (!rec) throw new Error(`${label}: no recorded ${input} answer for case ${c.id}`)
        if (rec.error) throw new Error(`${label}: case ${c.id} ${input} failed when recorded: ${rec.error}`)
        const transcript = input === 'text' ? spoken(c.script) : heard.get(c.id)!
        return scoreCase(c, resolveModelTrip(readModelTrip(rec.output), transcript, cities))
      })
      for (const s of scores) console.log(`${label} ${name} ${input.padEnd(5)} ${s.perfect ? 'PASS' : 'MISS'} #${s.id} stops ${s.stopsRight}/3 modes ${s.modesRight}/2  ${s.got}`)
      console.log(`${label} ${name} ${input} summary`, summarize(scores))
      expect(scores).toHaveLength(10)
    }
  })

  it('reports speed and cost', () => {
    const ms = run.results.map((r) => r.ms ?? 0).sort((a, b) => a - b)
    const usd = run.results.reduce((a, r) => a + (r.usd ?? 0), 0)
    console.log(`${label} ${run.effort} effort: median ${ms[Math.floor(ms.length / 2)]} ms, slowest ${ms[ms.length - 1]} ms, about $${(usd / run.results.length).toFixed(4)} a trip`)
    expect(run.results).toHaveLength(40)
  })
})
