import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import { Button } from '@azerxim/sulfur-sdk/ui'
import { useI18n } from '../../preferences'

/** Couleur du point d'état d'un serveur installé. */
const STATE_DOTS = {
  running: 'border-emerald-400 bg-emerald-400',
  starting: 'border-amber-300 bg-amber-300 animate-pulse',
  error: 'border-red-400 bg-red-400',
  stopped: 'border-slate-500'
}

/** Point d'état (plein en marche, creux à l'arrêt) et libellé facultatif. */
export function ServerStateDot({ state, label }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-slate-400">
      <span className={`size-2 shrink-0 rounded-full border ${STATE_DOTS[state] ?? STATE_DOTS.stopped}`} />
      {label}
    </span>
  )
}

/** Commande lancée ou adresse jointe, telle qu'affichée dans les listes. */
export const serverTarget = (s) =>
  s.transport === 'stdio' || s.launch ? [s.command, ...(s.args ?? [])].join(' ') : s.url

/** Bouton démarrer / arrêter d'un serveur. */
export function StartStopButton({ server, busy, onStart, onStop, size = 'sm' }) {
  const { t } = useI18n()
  const active = server.state === 'running' || server.state === 'starting'
  return active ? (
    <Button variant="danger" size={size} disabled={busy} onClick={onStop}>
      <FontAwesomeIcon icon={faStop} className="size-3.5" /> {t('ui.stop')}
    </Button>
  ) : (
    <Button variant="primary" size={size} disabled={busy} onClick={onStart}>
      <FontAwesomeIcon icon={faPlay} className="size-3.5" /> {busy ? t('ui.starting') : t('ui.start')}
    </Button>
  )
}
