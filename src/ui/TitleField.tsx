import { type Dispatch, useId } from 'react'
import { type Trip, type TripAction, autoTitle } from '../state/trip'

/** The words over the video and the photo: the trip's own title, a name made from its stops when that is empty, or none at all. */
export function TitleField({ trip, dispatch, onEdit }: { trip: Trip; dispatch: Dispatch<TripAction>; onEdit?: () => void }) {
  const id = useId()
  return (
    <div className="title-row">
      <label htmlFor={id}>Title</label>
      <input
        id={id}
        type="text"
        value={trip.showTitle ? trip.title : ''}
        placeholder={trip.showTitle ? autoTitle(trip.stops) : 'No title'}
        disabled={!trip.showTitle}
        maxLength={48}
        autoComplete="off"
        enterKeyHint="done"
        onFocus={onEdit}
        onChange={(e) => dispatch({ type: 'setTitle', title: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <span className="switch">
        <input
          type="checkbox"
          role="switch"
          aria-label="Show title"
          checked={trip.showTitle}
          onChange={(e) => {
            dispatch({ type: 'showTitle', show: e.target.checked })
            onEdit?.()
          }}
        />
      </span>
    </div>
  )
}
