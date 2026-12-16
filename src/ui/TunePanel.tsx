// Throwaway tuning tool, opened with ?tune in the address. Not part of the product.
import { PALETTES } from '../scene/palette'
import { DEFAULT_TUNING, type Tuning } from '../scene/timeline'

interface Props {
  tuning: Tuning
  onTuning: (t: Tuning) => void
  paletteId: string
  onPalette: (id: string) => void
}

const SLIDERS: { key: keyof Tuning; label: string; min: number; max: number; step: number }[] = [
  { key: 'introSeconds', label: 'Intro seconds', min: 1.5, max: 6, step: 0.1 },
  { key: 'holdSeconds', label: 'Hold at each stop', min: 0.8, max: 4, step: 0.1 },
  { key: 'legMinSeconds', label: 'Shortest leg', min: 1.5, max: 6, step: 0.1 },
  { key: 'legMaxSeconds', label: 'Longest leg', min: 3, max: 12, step: 0.1 },
  { key: 'outroSeconds', label: 'Outro seconds', min: 1.5, max: 7, step: 0.1 },
  { key: 'stopZoom', label: 'Stop distance', min: 0.4, max: 2.5, step: 0.05 },
  { key: 'stopPitch', label: 'Stop camera pitch', min: 25, max: 85, step: 1 },
  { key: 'planePullback', label: 'Plane pull back', min: 0.4, max: 2.5, step: 0.05 },
  { key: 'groundChase', label: 'Ground chase distance', min: 0.4, max: 2.5, step: 0.05 },
  { key: 'fovKick', label: 'Speed lens kick', min: 0, max: 40, step: 1 },
  { key: 'streaks', label: 'Speed streaks', min: 0, max: 2, step: 0.05 },
  { key: 'introSpin', label: 'Intro spin', min: 0, max: 2.5, step: 0.05 },
  { key: 'chaseYaw', label: 'Chase side angle', min: 0, max: 1.2, step: 0.02 },
]

export function TunePanel({ tuning, onTuning, paletteId, onPalette }: Props) {
  return (
    <aside className="tune" aria-label="Tuning">
      <h2>Tuning</h2>
      <label className="field">
        <span>Palette</span>
        <select value={paletteId} onChange={(e) => onPalette(e.target.value)}>
          {Object.values(PALETTES).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {SLIDERS.map((s) => (
        <label className="field" key={s.key}>
          <span>
            {s.label} <output>{tuning[s.key]}</output>
          </span>
          <input
            className="scrubber"
            type="range"
            min={s.min}
            max={s.max}
            step={s.step}
            value={tuning[s.key]}
            onChange={(e) => onTuning({ ...tuning, [s.key]: Number(e.target.value) })}
          />
        </label>
      ))}
      <div className="tune-actions">
        <button className="button button-soft" onClick={() => onTuning(DEFAULT_TUNING)}>
          Reset values
        </button>
        <button className="button button-soft" onClick={() => navigator.clipboard.writeText(JSON.stringify({ paletteId, ...tuning }, null, 2))}>
          Copy values
        </button>
      </div>
    </aside>
  )
}
