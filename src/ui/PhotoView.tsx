import type { SyntheticEvent } from 'react'
import { PHOTO_SHAPES, photoSummary } from '../export/routePhoto'
import type { Photo } from './usePhoto'

/** The photo itself, or a word about it while it is being made. */
export function PhotoView({ photo, onLoad }: { photo: Photo; onLoad?: (e: SyntheticEvent<HTMLImageElement>) => void }) {
  const { made, error } = photo
  const shape = made && PHOTO_SHAPES.find((s) => s.id === made.shape)
  return (
    <div className="photo" aria-busy={!made && !error}>
      {made && shape ? (
        <img key={made.url} src={made.url} width={shape.width} height={shape.height} onLoad={onLoad} alt={`Map of ${made.film.title}: ${made.film.stops.map((s) => s.name).join(', ')}. ${photoSummary(made.film)}.`} />
      ) : (
        !error && <p role="status">Making your photo</p>
      )}
    </div>
  )
}
