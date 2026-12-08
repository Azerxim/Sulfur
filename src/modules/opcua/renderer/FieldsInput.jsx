import { CommitInput } from '@azerxim/sulfur-sdk/ui'
import { formatFields, parseFields } from '../shared/fields'
import { t } from '../shared/i18n'

/**
 * Liste de champs ou d'arguments saisie sous la forme « Nom:Type, Autre:Type[] ». `types` : types
 * acceptés (par défaut les types de base ; avec les types structurés pour les structures imbriquées).
 */
export default function FieldsInput({ value, onChange, onError, types, className = '', ...props }) {
  return (
    <CommitInput
      {...props}
      className={`font-mono ${className}`}
      value={formatFields(value)}
      onCommit={(text) => {
        try {
          onChange(parseFields(text, types))
        } catch (err) {
          onError(t('opcua.errors.invalidFields', { part: err.message }))
        }
      }}
    />
  )
}
