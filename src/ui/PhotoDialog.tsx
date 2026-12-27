import { useEffect, useId, useRef, useState } from 'react'
import { Download, Share } from 'lucide-react'
import type { Film } from '../scene/film'
import { Choice } from './ExportDialog'
import { closeDialog } from './motion'
import { PhotoView } from './PhotoView'
import { SHAPE_OPTIONS, type ShapeId, usePhoto } from './usePhoto'

/** Export photo on a laptop, where the film keeps its place on screen. On a phone the photo is part of Share. */
export function PhotoDialog({ film, shape, onShape, onClose }: { film: Film; shape: ShapeId; onShape: (shape: ShapeId) => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const photo = usePhoto(film, shape, true)
  const { made, error, sharing, share } = photo
  // Decided once, so the word does not change while the photo is being made.
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches)

  useEffect(() => dialogRef.current?.showModal(), [])

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={headingId} onClose={onClose}>
      <h2 id={headingId} className="dialog-title">
        Export photo
      </h2>
      <PhotoView photo={photo} />
      <Choice legend="Shape" value={shape} options={SHAPE_OPTIONS} onChange={onShape} />
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button button-soft" onClick={() => void closeDialog(dialogRef.current)}>
          Not now
        </button>
        {made && sharing && (
          <button className="button button-primary" onClick={() => void share()}>
            <Share size={18} strokeWidth={2.2} aria-hidden />
            Share photo
          </button>
        )}
        {made && !sharing && (
          <a className="button button-primary" href={made.url} download={made.file.name}>
            <Download size={18} strokeWidth={2.2} aria-hidden />
            Download photo
          </a>
        )}
        {!made && (
          <button className="button button-primary" disabled>
            {touch ? 'Share photo' : 'Download photo'}
          </button>
        )}
      </div>
    </dialog>
  )
}
