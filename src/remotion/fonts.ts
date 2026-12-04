import { loadFont as loadAnton } from '@remotion/google-fonts/Anton'
import { loadFont as loadArchivoBlack } from '@remotion/google-fonts/ArchivoBlack'
import { loadFont as loadBebasNeue } from '@remotion/google-fonts/BebasNeue'
import { loadFont as loadDMSans } from '@remotion/google-fonts/DMSans'
import { loadFont as loadInter } from '@remotion/google-fonts/Inter'
import { loadFont as loadLato } from '@remotion/google-fonts/Lato'
import { loadFont as loadMontserrat } from '@remotion/google-fonts/Montserrat'
import { loadFont as loadNunito } from '@remotion/google-fonts/Nunito'
import { loadFont as loadOswald } from '@remotion/google-fonts/Oswald'
import { loadFont as loadPoppins } from '@remotion/google-fonts/Poppins'
import { loadFont as loadRoboto } from '@remotion/google-fonts/Roboto'
import { loadFont as loadSpaceGrotesk } from '@remotion/google-fonts/SpaceGrotesk'

const latin: Array<'latin'> = ['latin']
const options = { subsets: latin, ignoreTooManyRequestsWarning: true }

// Load only the curated families/weights we expose; the Player and render worker
// wait for these before showing text frames.
const loaded = {
  Montserrat: loadMontserrat('normal', { ...options, weights: ['400', '700', '900'] }),
  Poppins: loadPoppins('normal', { ...options, weights: ['400', '700', '800'] }),
  Inter: loadInter('normal', { ...options, weights: ['400', '600', '700'] }),
  'Archivo Black': loadArchivoBlack('normal', { ...options, weights: ['400'] }),
  'DM Sans': loadDMSans('normal', { ...options, weights: ['400', '500', '700'] }),
  Anton: loadAnton('normal', { ...options, weights: ['400'] }),
  'Bebas Neue': loadBebasNeue('normal', { ...options, weights: ['400'] }),
  Oswald: loadOswald('normal', { ...options, weights: ['400', '700'] }),
  Roboto: loadRoboto('normal', { ...options, weights: ['400', '700'] }),
  Lato: loadLato('normal', { ...options, weights: ['400', '700'] }),
  Nunito: loadNunito('normal', { ...options, weights: ['400', '700'] }),
  'Space Grotesk': loadSpaceGrotesk('normal', { ...options, weights: ['400', '700'] })
} as const

export type LoadedFontFamily = keyof typeof loaded

export function fontFamilyFor(name: string): string {
  const entry = loaded[name as LoadedFontFamily]
  return entry ? entry.fontFamily : `"${name}", Inter, sans-serif`
}

export function waitForCaptionFonts(): Promise<unknown> {
  return Promise.all(Object.values(loaded).map((entry) => entry.waitUntilDone()))
}
