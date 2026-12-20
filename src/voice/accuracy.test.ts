import { describe, expect, it } from 'vitest'
import { loadCities } from '../geo/places'
import { parseTrip } from './parse'
import { type SimCase, scoreCase, spoken, summarize } from './score'
import tunedCases from './fixtures/sim-cases.json'
import tunedTranscripts from './fixtures/sim-transcripts.json'
import holdoutCases from './fixtures/holdout-cases.json'
import holdoutTranscripts from './fixtures/holdout-transcripts.json'

/*
  Accuracy of voice planning on three-stop trips. Each set was written blind by a separate agent that never saw the parser.
  - "tuned": cases 1 to 10. The parser was fixed against these, so their scores flatter it.
  - "holdout": cases 11 to 20, written after the fixes and never tuned against. The honest number.
  Each set is read twice: as the clean text of the script, and as whisper.cpp (base.en) heard it when macOS voices
  spoke the script with its real pauses (scripts/voice_sim_audio.py). Mishearings in the transcripts are the recogniser's.
  These tests report. They fail only if a set goes missing, so a regression shows in the printed table.
*/

type Transcript = { id: number; transcript: string }

const sets: [string, SimCase[], Transcript[]][] = [
  ['tuned', tunedCases as SimCase[], tunedTranscripts as Transcript[]],
  ['holdout', holdoutCases as SimCase[], holdoutTranscripts as Transcript[]],
]

describe.each(sets)('voice accuracy, %s set', (name, cases, transcripts) => {
  it('reads the scripts as clean text', async () => {
    const cities = await loadCities()
    const scores = cases.map((c) => scoreCase(c, parseTrip(spoken(c.script), cities)))
    for (const s of scores) console.log(`${name} text  ${s.perfect ? 'PASS' : 'MISS'} #${s.id} stops ${s.stopsRight}/3 modes ${s.modesRight}/2  ${s.got}`)
    console.log(`${name} text summary`, summarize(scores))
    expect(scores).toHaveLength(10)
  })

  it('reads what speech recognition heard', async () => {
    const cities = await loadCities()
    const byId = new Map(transcripts.map((t) => [t.id, t.transcript]))
    const scores = cases.map((c) => {
      const heard = byId.get(c.id)
      if (heard === undefined) throw new Error(`No transcript for case ${c.id}`)
      return scoreCase(c, parseTrip(heard, cities))
    })
    for (const s of scores) console.log(`${name} audio ${s.perfect ? 'PASS' : 'MISS'} #${s.id} stops ${s.stopsRight}/3 modes ${s.modesRight}/2  ${s.got}`)
    console.log(`${name} audio summary`, summarize(scores))
    expect(scores).toHaveLength(10)
  })
})
