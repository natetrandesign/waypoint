import { type Dispatch, useEffect, useId, useMemo, useRef, useState } from 'react'
import { CarFront, Mic, Plane, Sailboat, TrainFront } from 'lucide-react'
import { type City, loadCities, placeLine } from '../geo/places'
import { MODE_LABEL, type Stop, type TripAction } from '../state/trip'
import { VOICE_EXAMPLES } from '../voice/examples'
import { type Listener, type ListenerError, SILENCE_LIMIT_MS, createListener, isSupported } from '../voice/listener'
import { type ParsedTrip, cleanTranscript, parseTrip } from '../voice/parse'
import { closeDialog } from './motion'

const MODE_ICON = { plane: Plane, car: CarFront, train: TrainFront, boat: Sailboat } as const

const ERROR_TEXT: Record<ListenerError, string> = {
  blocked: 'The microphone is blocked. Allow it for this site in the browser settings, or type the trip below.',
  'no-microphone': 'No microphone was found. Type the trip below instead.',
  network: 'Speech recognition could not reach its service. Type the trip below instead.',
  unsupported: 'This browser has no speech recognition. Chrome and Safari do. Type the trip below instead.',
  other: 'Listening stopped with an error. Try again, or type the trip below.',
}

type Phase =
  | { kind: 'ready' }
  | { kind: 'listening'; final: string; interim: string; silentMs: number }
  | { kind: 'review'; text: string; parsed: ParsedTrip }

interface Props {
  stops: readonly Stop[]
  dispatch: Dispatch<TripAction>
  /** The stops are in the trip. */
  onAdded: () => void
  onClose: () => void
}

/** Plan the route by talking. Nothing reaches the trip until the person has seen what was understood. */
export function VoiceDialog({ stops, dispatch, onAdded, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const listenerRef = useRef<Listener | null>(null)
  const [cities, setCities] = useState<City[] | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'ready' })
  const [error, setError] = useState<string | null>(isSupported() ? null : ERROR_TEXT.unsupported)
  const [typing, setTyping] = useState(!isSupported())
  const [draft, setDraft] = useState('')
  const headingId = useId()
  const draftId = useId()

  useEffect(() => {
    dialogRef.current?.showModal()
    loadCities().then(setCities, (e: unknown) => setError(`The city list could not load. ${e instanceof Error ? e.message : String(e)}`))
    return () => listenerRef.current?.cancel()
  }, [])

  const read = (text: string) => {
    if (!cities) throw new Error('City list not loaded')
    const parsed = parseTrip(text, cities)
    setDraft(parsed.cleaned)
    setPhase({ kind: 'review', text: parsed.cleaned, parsed })
  }

  const listen = () => {
    setError(null)
    setTyping(false)
    const listener = createListener({
      onUpdate: ({ final, interim, silentMs }) => setPhase({ kind: 'listening', final, interim, silentMs }),
      onDone: (text) => {
        listenerRef.current = null
        if (text.trim()) read(text)
        else {
          setPhase({ kind: 'ready' })
          setError('Nothing was heard. Check the microphone and try again.')
        }
      },
      onError: (kind) => {
        listenerRef.current = null
        setPhase({ kind: 'ready' })
        setError(ERROR_TEXT[kind])
        setTyping(true)
      },
    })
    listenerRef.current = listener
    setPhase({ kind: 'listening', final: '', interim: '', silentMs: 0 })
    listener.start()
  }

  const apply = (replace: boolean) => {
    if (phase.kind !== 'review') throw new Error('Nothing to add yet')
    if (replace) dispatch({ type: 'replace', trip: { title: '', stops: [] } })
    let previousId = replace ? null : (stops[stops.length - 1]?.id ?? null)
    for (const s of phase.parsed.stops) {
      const id = crypto.randomUUID()
      dispatch({ type: 'addStop', id, place: s.place })
      // A mode the person said overrides the guess addStop made for the leg into this stop.
      if (previousId && s.arrivalMode) dispatch({ type: 'setMode', id: previousId, mode: s.arrivalMode })
      previousId = id
    }
    onAdded()
    void closeDialog(dialogRef.current)
  }

  const heard = phase.kind === 'listening' ? cleanTranscript(phase.final) : ''
  // Words still being recognised carry on the sentence, so they keep a lower-case start.
  const pendingRaw = phase.kind === 'listening' ? cleanTranscript(phase.interim) : ''
  const pending = heard ? pendingRaw.charAt(0).toLowerCase() + pendingRaw.slice(1) : pendingRaw
  const secondsLeft = phase.kind === 'listening' ? Math.ceil((SILENCE_LIMIT_MS - phase.silentMs) / 1000) : 0
  const pausing = phase.kind === 'listening' && phase.silentMs > 1500 && (heard || pending)

  return (
    <dialog ref={dialogRef} className="dialog voice" aria-labelledby={headingId} onClose={onClose}>
      <h2 id={headingId} className="dialog-title">
        Say your route
      </h2>

      {phase.kind !== 'review' && (
        <>
          <p className="dialog-lead">
            Name the cities in the order you went and how you got between them. Take your time: pauses of up to {SILENCE_LIMIT_MS / 1000} seconds are fine.
          </p>

          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          {typing ? (
            <div className="field">
              <label htmlFor={draftId}>Your trip, in your words</label>
              <textarea id={draftId} className="voice-text" rows={4} value={draft} placeholder={VOICE_EXAMPLES[0]} onChange={(e) => setDraft(e.target.value)} />
            </div>
          ) : (
            <div className="voice-box" aria-live="polite">
              {phase.kind === 'listening' && (heard || pending) ? (
                <p className="voice-heard">
                  {heard} <span className="voice-pending">{pending}</span>
                </p>
              ) : (
                // Greyed out: what to say, not what was said.
                <ul className="voice-examples" aria-label="Things you could say">
                  {VOICE_EXAMPLES.map((e) => (
                    <li key={e}>“{e}”</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <p className="voice-status" role="status">
            {phase.kind === 'listening' ? (pausing ? `Still listening. Stops in ${secondsLeft} s if you are done.` : 'Listening…') : ''}
          </p>
          {pausing && (
            <div className="voice-meter" aria-hidden>
              <span style={{ transform: `scaleX(${Math.max(0, 1 - phase.silentMs / SILENCE_LIMIT_MS)})` }} />
            </div>
          )}

          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => void closeDialog(dialogRef.current)}>
              Cancel
            </button>
            {typing ? (
              <button className="button button-primary" disabled={!cities || !draft.trim()} onClick={() => read(draft)}>
                Read it
              </button>
            ) : phase.kind === 'listening' ? (
              <button className="button button-primary" onClick={() => listenerRef.current?.finish()}>
                Done
              </button>
            ) : (
              <button className="button button-primary" disabled={!cities} onClick={listen}>
                <Mic size={18} strokeWidth={2.2} aria-hidden />
                Start talking
              </button>
            )}
          </div>
          {!typing && phase.kind === 'ready' && (
            <>
              <button className="button button-quiet voice-switch" onClick={() => setTyping(true)}>
                Type it instead
              </button>
              {/* Said plainly because the audio leaves the device: the browser's own service turns it into text. */}
              <p className="voice-privacy">Your browser turns speech into text: Chrome uses Google, Safari uses Apple. Waypoint keeps only the words, on this device.</p>
            </>
          )}
        </>
      )}

      {phase.kind === 'review' && <Review parsed={phase.parsed} text={phase.text} existing={stops.length} draftId={draftId} draft={draft} setDraft={setDraft}
        onRead={() => read(draft)} onAgain={() => { setDraft(''); setPhase({ kind: 'ready' }); if (isSupported()) setTyping(false) }} onApply={apply}
        onCancel={() => void closeDialog(dialogRef.current)} />}
    </dialog>
  )
}

interface ReviewProps {
  parsed: ParsedTrip
  text: string
  existing: number
  draftId: string
  draft: string
  setDraft: (s: string) => void
  onRead: () => void
  onAgain: () => void
  onApply: (replace: boolean) => void
  onCancel: () => void
}

function Review({ parsed, text, existing, draftId, draft, setDraft, onRead, onAgain, onApply, onCancel }: ReviewProps) {
  const found = parsed.stops.length
  const changed = useMemo(() => draft.trim() !== text.trim(), [draft, text])
  return (
    <>
      <p className="dialog-lead" role="status">
        {found === 0 ? 'No cities were recognised.' : `Heard ${found} ${found === 1 ? 'stop' : 'stops'}. Check them before adding.`}
      </p>

      {found > 0 && (
        <ol className="voice-route">
          {parsed.stops.map((s, i) => {
            const Icon = s.arrivalMode ? MODE_ICON[s.arrivalMode] : null
            return (
              <li key={`${s.place.name}-${i}`}>
                {i > 0 && (
                  <p className="voice-leg">
                    {Icon && <Icon size={16} strokeWidth={2} aria-hidden />}
                    <span>{s.arrivalMode ? MODE_LABEL[s.arrivalMode] : 'Way not said. Waypoint will guess, and you can change it.'}</span>
                  </p>
                )}
                <div className="voice-stop">
                  <span className="stop-number" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="stop-place">
                    <span className="voice-stop-name">{s.place.name}</span>
                    <span className="stop-country">
                      {placeLine(s.place.country, s.place.region)}
                      {s.guessed && `, heard as “${s.heard}”`}
                    </span>
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {parsed.notes.length > 0 && (
        <ul className="voice-notes">
          {parsed.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="field">
        <label htmlFor={draftId}>What was heard, without the ums. Fix a word and read it again.</label>
        <textarea id={draftId} className="voice-text" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
      </div>

      <div className="dialog-actions">
        {changed ? (
          <button className="button button-soft" onClick={onRead}>
            Read it again
          </button>
        ) : (
          <button className="button button-soft" onClick={onAgain}>
            Start over
          </button>
        )}
        {existing > 0 && found > 0 && (
          <button className="button button-soft" onClick={() => onApply(true)}>
            Replace my trip
          </button>
        )}
        <button className="button button-primary" disabled={found === 0 || changed} onClick={() => onApply(false)}>
          {existing > 0 ? 'Add to my trip' : `Add ${found} ${found === 1 ? 'stop' : 'stops'}`}
        </button>
      </div>
      <button className="button button-quiet voice-switch" onClick={onCancel}>
        Cancel
      </button>
    </>
  )
}
