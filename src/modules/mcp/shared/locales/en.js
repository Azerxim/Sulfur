export default {
  mcp: {
    name: 'MCP',
    description: 'Simulated MCP servers, AI control of Sulfur and MCP client (Streamable HTTP)',
    emptyHint:
      'Add a simulated server to test an MCP client or AI agent, or a client to query an MCP server. AI control of Sulfur is set up in Settings → AI control.',
    roles: {
      server: 'Simulated server'
    },
    endpoint: {
      running: 'Running · {count} request(s) · {sessions} session(s)',
      host: 'Listen interface',
      port: 'Port (TCP)',
      path: 'Path',
      token: 'Token (Bearer)',
      noToken: 'None: open access',
      generateToken: 'Generate a token',
      hint: 'Streamable HTTP transport (JSON responses). Requests from a web page whose origin is not localhost are rejected. Set a token before listening beyond this computer.'
    },
    activity: {
      sessions: 'Sessions ({count})',
      client: 'Client',
      version: 'Protocol',
      requests: 'Requests',
      last: 'Last',
      noSession: 'No open session.',
      stopped: 'Server stopped.',
      log: 'Log',
      clear: 'Clear the log',
      empty: 'No events.'
    },
    server: {
      title: 'Simulated MCP server'
    },
    info: {
      title: 'Server identity',
      name: 'Name (serverInfo)',
      version: 'Version',
      instructions: 'Instructions',
      instructionsHint: 'Optional text returned to the client on initialization'
    },
    catalog: {
      heading: 'Catalog',
      tools: 'Tools ({count})',
      resources: 'Resources ({count})',
      prompts: 'Prompts ({count})',
      empty: 'No items.',
      hint: 'Responses are templates: {{zone}} is replaced with the "zone" argument, {{args}} with all arguments as JSON. Changes apply immediately to a running server.',
      toolName: 'Tool name',
      title: 'Title',
      description: 'Description',
      inputSchema: 'Input schema (JSON Schema)',
      responseType: 'Response',
      responseTypes: {
        text: 'Text',
        json: 'JSON (structuredContent)',
        error: 'Execution error (isError)'
      },
      response: 'Response content',
      calls: '{count} call(s) since start',
      uri: 'URI',
      mimeType: 'MIME type',
      content: 'Content',
      arguments: 'Arguments (comma-separated)',
      promptText: 'Message text'
    },
    client: {
      title: 'MCP client',
      connectedTo: 'Connected · {server} · {version}',
      url: 'Server URL (Streamable HTTP)',
      local: 'Local server…',
      controlServer: 'Sulfur control',
      localHint: 'Connect to an MCP server started in Sulfur',
      timeout: 'Timeout (ms)',
      explorer: 'Explorer',
      select: {
        tools: 'Tool',
        resources: 'Resource',
        prompts: 'Prompt'
      },
      arguments: 'Arguments (JSON)',
      execute: {
        tools: 'Call tool',
        resources: 'Read resource',
        prompts: 'Get prompt'
      },
      result: 'Result',
      toolError: 'Error result (isError): the tool reports a failure',
      nothing: 'The server announces no item of this kind.',
      invalidArgs: 'Invalid JSON arguments: {message}',
      history: 'Exchanges ({count})',
      clearHistory: 'Clear history',
      noHistory: 'No exchanges.'
    },
    log: {
      started: 'Server started: {url}',
      stopped: 'Server stopped',
      socketError: 'Network error: {message}',
      originRejected: 'Request rejected: non-local origin {origin}',
      unauthorized: 'Request from {address} rejected: missing or wrong token',
      parseError: 'Request rejected: invalid JSON',
      notification: 'Notification {method}',
      sessionOpened: 'Session {session} opened by {client} (protocol {version})',
      sessionClosed: 'Session {session} closed by the client',
      requestError: '{method}: {message}',
      catalogUpdated: 'Catalog updated',
      faultCut: 'Connection cut on {method} (injected fault)',
      faultNoResponse: 'No response to {method} (injected fault)',
      faultStatus: 'HTTP {status} returned to {method} (injected fault)',
      faultException: 'JSON-RPC error {code} returned to {method} (injected fault)',
      faultInjected: 'Fault {id} injected: {type} in {module}',
      faultsCleared: 'Fault(s) cleared: {ids}'
    },
    errors: {
      invalidPort: 'Invalid port (1 to 65535)',
      portPrivileged: 'Port {port} requires administrator rights: choose a port ≥ 1024',
      portInUse: 'Port {port} is already in use',
      invalidToolName: 'Invalid tool name: "{name}" (letters, digits, _ . -, at most 128 characters)',
      duplicateTool: 'Duplicate tool: {name}',
      invalidResponseType: 'Invalid response type',
      invalidSchema: 'Invalid input schema for {tool}: {message}',
      schemaNotObject: 'The input schema of {tool} must be of type "object"',
      invalidJsonResponse: 'The tool response is not valid JSON: {message}',
      emptyUri: 'A resource URI is empty',
      duplicateResource: 'Duplicate resource: {uri}',
      emptyPromptName: 'A prompt name is empty',
      duplicatePrompt: 'Duplicate prompt: {name}',
      unknownModule: 'Unknown module or module without points: {id}',
      noKeys: 'Give at least one point key',
      tooManyKeys: 'At most {max} points per read',
      writeDisabled: 'Writing data points is not allowed on this server',
      invalidUrl: 'Invalid URL: {url}',
      alreadyConnected: 'The client is already connected',
      httpStatus: 'HTTP response {status}: {text}',
      invalidReply: 'Unreadable server reply, or no JSON-RPC response',
      rpc: 'JSON-RPC error {code}: {message}',
      timeout: 'No response within the timeout ({timeout} ms)',
      sessionExpired: 'Session expired or closed by the server: reconnect',
      unsupportedVersion: 'Unsupported protocol version: {version}',
      faultsDisabled: 'Fault injection is not allowed on this server',
      tooManyFaults: 'At most {max} active faults',
      unsupportedFault: 'Fault "{type}" is not supported by {module} (available: {types})',
      invalidFaultCode: 'Invalid code {code} for this fault (available: {codes})',
      invalidDelay: 'Give a positive delay in milliseconds (params.ms)',
      faultWithoutPoints: 'The {type} fault cannot target specific points',
      pointOutsideModule: 'Point {key} does not belong to module {module}',
      invalidDuration: 'Invalid duration (0 to {max} s)',
      unknownFault: 'Unknown fault: {id}'
    }
  }
}
