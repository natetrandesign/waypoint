import { setFilmFonts } from '../scene/overlay'

/*
  Trial type pairings, each a serif for headings with a plain sans for everything else.
  Open the app with ?type=besley, ?type=literata or ?type=source to see one. With no ?type the app keeps its own type.
  This file and its fonts go once one pairing is chosen.
*/
type Pairing = { display: string; sans: string; load: () => Promise<unknown> }

const PAIRINGS: Record<string, Pairing> = {
  // A Clarendon, the slab the old park and trail signs were cut in, over the plain sans of US public signage.
  besley: {
    display: '"Besley Variable"',
    sans: '"Public Sans Variable"',
    load: () => Promise.all([import('@fontsource-variable/besley'), import('@fontsource-variable/public-sans')]),
  },
  // A sturdy book serif with a display cut for big sizes, over a modern grotesque. Reads like a printed travel guide.
  literata: {
    display: '"Literata Variable"',
    sans: '"Hanken Grotesk Variable"',
    load: () => Promise.all([import('@fontsource-variable/literata/opsz.css'), import('@fontsource-variable/hanken-grotesk')]),
  },
  // One family in two cuts, built to sit together. Quiet, like the index of an atlas.
  source: {
    display: '"Source Serif 4 Variable"',
    sans: '"Source Sans 3 Variable"',
    load: () => Promise.all([import('@fontsource-variable/source-serif-4/opsz.css'), import('@fontsource-variable/source-sans-3')]),
  },
}

/** Applies the pairing named in ?type, if there is one, to the page and to the film. */
export async function applyTypeTrial(): Promise<void> {
  const name = new URLSearchParams(window.location.search).get('type')
  if (name === null) return
  const pairing = PAIRINGS[name]
  if (!pairing) throw new Error(`Unknown ?type "${name}". Use one of: ${Object.keys(PAIRINGS).join(', ')}.`)
  await pairing.load()
  document.documentElement.style.setProperty('--display', `${pairing.display}, Georgia, serif`)
  document.documentElement.style.setProperty('--sans', `${pairing.sans}, -apple-system, 'Helvetica Neue', Arial, sans-serif`)
  setFilmFonts(pairing.display, pairing.sans)
}
