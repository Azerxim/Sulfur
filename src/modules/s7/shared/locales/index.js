import { registerMessages } from '@azerxim/sulfur-sdk'
import fr from './fr'
import en from './en'

/** Dictionnaires du module Siemens S7, une entrée par langue de `languages.js` (S7CommPlus compris). */
registerMessages({ fr, en }, 's7')
