import { faRobot } from '@fortawesome/free-solid-svg-icons'
import { MCP_MODULE } from '../shared/constants'
import McpView from './McpView'
import '../shared/locales'

/** Partie "renderer" du module MCP. */
export default {
  manifest: MCP_MODULE,
  icon: faRobot,
  Component: McpView
}
