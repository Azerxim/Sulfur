# MCP module

[Documentation](../README.md) · [All modules](../README.md#modules) · **English** · [Français](../../fr/modules/mcp.md)

The [Model Context Protocol](https://modelcontextprotocol.io) (MCP) connects AI assistants and agents
to tools and data. The module speaks MCP over **Streamable HTTP** (JSON-RPC requests over POST, JSON
responses; protocol versions 2025-11-25, 2025-06-18 and 2025-03-26).

- **Multiple instances**: as many simulated servers and clients as needed, each in its own tab; none
  exists at first.

- **Simulated server** (default port 3100, path `/mcp`): catalog editable while running
  - **tools**: name, title, description, input schema (JSON Schema) and response; the response is a
    template (`{{zone}}` replaced with the `zone` argument, `{{args}}` with all arguments as JSON)
    returned as text, as JSON (`structuredContent`) or as an execution error (`isError`);
  - **resources** (URI, MIME type, content) and **prompts** (arguments, message text);
  - name, version and instructions announced on initialization.

  Sessions (`Mcp-Session-Id`) with each one's client and protocol version, call count per tool, and a
  log whose lines expand to show the JSON-RPC request and response.
- **Client**: connects to any Streamable HTTP MCP server (JSON or SSE responses), including Sulfur's
  own and AI control (“Local server” list), with an optional token; explorer for tools (arguments
  prefilled from the schema), resources and prompts; exchange history.
- **Security**: listens on `127.0.0.1` by default; optional Bearer token, editable while running;
  requests from a web page whose origin is not local are rejected (DNS rebinding protection). Set a
  token before listening on another interface.
- Points for the simulator and trends: server requests, sessions and tool calls; client connection
  and latency.
- Simulator and AI control faults (simulated servers): delay, no response, connection cut, JSON-RPC
  error (-32603, -32602, -32601), HTTP error response (500, 503, 429, 401).

## AI control of Sulfur

_Settings → AI control_: the application's MCP server (default port 3200, off at first, restarted when
Sulfur starts if turned on), independent of whether the module is enabled. It gives an AI such as
Claude access to the **data points** of all active modules and can **inject faults** into them:

| Tool                          | Purpose                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `list_modules`                | Active modules, point count, available faults (accepted codes, point targeting)               |
| `list_points`                 | Point keys (filter by module, text, writable points)                                          |
| `read_points`                 | Current values                                                                                |
| `write_point`                 | Writes a writable point (can be disabled)                                                     |
| `inject_fault`                | Fault in a module: type, settings (`ms`, `code`), targeted points, duration (can be disabled) |
| `list_faults`, `clear_faults` | Faults injected by the AI, clearing one or all                                                |

Three permissions, off by default, add management tools:

| Tool (permission)                                                        | Purpose                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `list_instances` (management)                                            | Module instances (servers, clients…), state, endpoint, roles       |
| `create_instance`, `rename_instance`, `remove_instance` (management)     | Creating, renaming, removing a stopped instance                    |
| `get_instance_config`, `set_instance_config` (management)                | Saved settings of an instance, by section (merged or replaced)     |
| `start_instance`, `stop_instance` (management)                           | Starting with the saved settings, stopping                         |
| `export_config`, `import_config` (management)                            | Configuration of every module, in the export file format           |
| `list_all_modules`, `set_module_enabled` (modules and updates)           | Enabled modules, enabling and disabling                            |
| `get_update_status`, `check_update`, `download_update`, `install_update` | Updating Sulfur (installing restarts it)                           |
| `list_flow_nodes`, `get_flows` (simulator flows)                         | Node types; editor flows, fault table, state, errors               |
| `set_flows` (simulator flows)                                            | Replacing the editor flows (and the fault table)                   |
| `deploy_flows`, `stop_flows`, `restart_flows` (simulator flows)          | Deploying, stopping and restarting the flows                       |
| `trigger_flow_node`, `get_flow_debug` (simulator flows)                  | Firing an inject node, debug messages and node statuses            |

Changes made by the AI (settings, import, modules) show up in the interface at once. A setting changed
on a running instance applies at its next start. A password the interface does not save (FTP, SFTP,
OPC UA client…) is missing when the AI starts the instance.

Flows sent with `set_flows` are checked (node types, wires, referenced faults) and completed (ids,
positions, default settings); they only run after `deploy_flows`, as with the Deploy button. A function
node runs JavaScript inside Sulfur without real isolation: the AI can only add or change one when the
**Function nodes** setting is on (unchanged ones from the editor are still accepted).

The tab gives the Claude Code command
(`claude mcp add --transport http sulfur http://127.0.0.1:3200/mcp`) and the JSON configuration for
other clients, and lists injected faults (each can be cleared), reachable modules and the request log.
The AI's faults add to the simulator's without erasing them; they are cleared when the server stops or
fault injection is turned off. The token is not part of the configuration export.

## Installed MCP servers

The **MCP servers** module (MCP group) is **disabled by default**: turn it on in _Settings → Modules_.
The **MCP** section of the sidebar then holds the MCP module, the **MCP servers** page and one entry per
installed server, with its state (running, starting, stopped, failed). It cannot be disabled while a
server is running.

- **Add**: name, **stdio** transport (command, arguments one per line, working directory, environment
  variables: Sulfur launches the process and talks to it over its standard input and output) or
  **Streamable HTTP** (URL, token, optional launch command), timeout, start when Sulfur starts.
  Example: TiaMcp, stdio transport, command `C:\Program Files\TiaMcp\TiaMcp.exe`.
- **Import** the servers declared in Claude Code (`~/.claude.json`), Claude Desktop, Cursor and
  VS Code; their files are not changed.
- **Server page**: start, stop, restart; announced server, protocol, process; explorer for tools,
  resources and prompts; log (the server's error output); JSON-RPC exchange history; configuration
  and removal.
- Launched processes (and their children) are stopped when the server stops and when Sulfur quits.

Limitations: no server-initiated SSE stream (GET returns 405), hence no unsolicited notifications
(`listChanged`) and no resource subscriptions; no OAuth authorization.
