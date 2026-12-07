import { useState } from 'react'
import { faAsterisk, faBook, faSitemap } from '@fortawesome/free-solid-svg-icons'
import { Button, Checkbox, Field, Input, Tabs, usePersistentState } from '@azerxim/sulfur-sdk/ui'
import { regexFromNode, wildcardToRegex } from '../shared/bulk'
import TagTree from './TagTree'
import { t } from '../shared/i18n'

/** Éléments de syntaxe proposés (ajoutés à la fin de l'expression). */
const TOKENS = [
  ['^', 'start'],
  ['$', 'end'],
  ['.', 'any'],
  ['\\.', 'dot'],
  ['.*', 'anything'],
  ['\\d+', 'digits'],
  ['[0-9]', 'range'],
  ['(…)', 'group', '()'],
  ['(?<nom>…)', 'named', '(?<n>)'],
  ['a|b', 'or', '|'],
  ['\\[\\d+\\]', 'index'],
  ['(?!…)', 'not', '(?!)']
]

/** Exemples d'expressions (remplacent l'expression). */
const EXAMPLES = [
  ['^Motor_(\\d+)\\.Speed$', 'motors'],
  ['\\.(Start|Stop)$', 'startStop'],
  ['^"?DB_Valves"?\\.', 'block'],
  ['\\[\\d+\\]$', 'elements'],
  ['^(?!.*Spare)', 'except']
]

/**
 * Aide à l'écriture des expressions régulières : aide-mémoire et exemples, motif à jokers (* ?)
 * converti, ou choix d'un bloc, d'une structure, d'un tableau ou d'une variable dans l'arborescence.
 */
export default function RegexHelper({ pattern, onChange, tags }) {
  const [state, setState] = usePersistentState('plcsim', 'regexHelper', { mode: 'cheatsheet', generalize: true })
  const [wildcard, setWildcard] = useState('')
  const converted = wildcardToRegex(wildcard)

  return (
    <div className="flex flex-col gap-3 rounded-md border border-ink-800 bg-ink-950/40 p-3">
      <Tabs
        value={state.mode}
        onChange={(mode) => setState((s) => ({ ...s, mode }))}
        tabs={[
          { id: 'cheatsheet', label: t('plcsim.regex.modes.cheatsheet'), icon: faBook },
          { id: 'wildcards', label: t('plcsim.regex.modes.wildcards'), icon: faAsterisk },
          { id: 'browse', label: t('plcsim.regex.modes.browse'), icon: faSitemap }
        ]}
      />

      {state.mode === 'cheatsheet' && (
        <div className="grid grid-cols-[1fr_1fr] gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-400">{t('plcsim.regex.syntax')}</span>
            {TOKENS.map(([label, key, insert]) => (
              <button
                key={key}
                className="flex items-baseline gap-3 rounded px-1.5 py-0.5 text-left hover:bg-ink-800"
                title={t('plcsim.regex.insert')}
                onClick={() => onChange(pattern + (insert ?? label))}
              >
                <code className="w-24 shrink-0 font-mono text-[13px] text-sulfur-300">{label}</code>
                <span className="text-xs text-slate-400">{t(`plcsim.regex.tokens.${key}`)}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-400">{t('plcsim.regex.examples')}</span>
            {EXAMPLES.map(([example, key]) => (
              <button
                key={key}
                className="flex flex-col rounded px-1.5 py-1 text-left hover:bg-ink-800"
                title={t('plcsim.regex.use')}
                onClick={() => onChange(example)}
              >
                <code className="font-mono text-[13px] text-sulfur-300">{example}</code>
                <span className="text-xs text-slate-400">{t(`plcsim.regex.samples.${key}`)}</span>
              </button>
            ))}
            <p className="mt-2 text-xs text-slate-500">{t('plcsim.regex.cheatsheetHint')}</p>
          </div>
        </div>
      )}

      {state.mode === 'wildcards' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-end gap-3">
            <Field className="flex-1" label={t('plcsim.regex.wildcard')}>
              <Input
                className="font-mono"
                value={wildcard}
                placeholder="Motor_*.Speed"
                spellCheck={false}
                onChange={(e) => setWildcard(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && converted && onChange(converted)}
              />
            </Field>
            <Button disabled={!converted} onClick={() => onChange(converted)}>
              {t('plcsim.regex.use')}
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            {converted ? (
              <>
                {t('plcsim.regex.converted')} <code className="font-mono text-sulfur-300">{converted}</code>
              </>
            ) : (
              t('plcsim.regex.wildcardHint')
            )}
          </p>
        </div>
      )}

      {state.mode === 'browse' &&
        (tags?.length ? (
          <div className="flex flex-col gap-2">
            <Checkbox
              label={t('plcsim.regex.generalize')}
              checked={state.generalize}
              onChange={(e) => setState((s) => ({ ...s, generalize: e.target.checked }))}
            />
            <TagTree
              tags={tags}
              className="max-h-72"
              onPick={(node) => onChange(regexFromNode(node, { generalizeDigits: state.generalize }))}
            />
            <p className="text-xs text-slate-500">{t('plcsim.regex.browseHint')}</p>
          </div>
        ) : (
          <p className="text-xs text-slate-500">{t('plcsim.regex.browseEmpty')}</p>
        ))}
    </div>
  )
}
