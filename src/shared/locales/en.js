/** Common application strings (English). */
export default {
  app: {
    tagline: 'Modular simulator',
    groups: {
      tools: 'Tools',
      automation: 'Industrial automation',
      it: 'IT and supervision',
      mcp: 'MCP'
    },
    noModule: 'No module loaded',
    moduleError: 'This page could not be displayed.',
    resetModuleConfig: 'Restore the module default configuration',
    retry: 'Retry',
    updateAvailable: 'Update available: v{version}',
    updateReady: 'Update ready: v{version}',
    search: 'Search…',
    searchPlaceholder: 'Go to a module or a page…',
    noResult: 'No result for “{query}”',
    paletteKeys: {
      navigate: 'navigate',
      open: 'open',
      close: 'close'
    },
    activity: {
      sessions: 'Running · {count} session(s)',
      running: 'Running',
      client: 'Client connected',
      active: 'Active',
      stopped: 'Stopped'
    },
    statusBar: {
      active: '{count} active module(s)',
      sessions: '{count} session(s)'
    }
  },
  errors: {
    unknownModule: 'Unknown module: {id}',
    invalidLogLevel: 'Unknown log level: {level}',
    unknownChannel: 'Function unavailable: {channel} (module disabled?)',
    externalBusy: 'Stop the servers and clients of these modules before refreshing the external modules: {modules}',
    modulesBusy: 'Stop the servers and clients of these modules before disabling them: {modules}',
    modulePackage: 'Module package refused: {problem}',
    packageExpired: 'This package is no longer waiting to be installed: choose it again.',
    packageNotFound: 'No package installed for the module “{id}”',
    config: {
      notJson: 'The file is not valid JSON',
      notSulfur: 'The file is not a Sulfur configuration',
      unsupportedVersion: 'Configuration format version {version} is not supported by this version of Sulfur',
      noModule: 'The file contains no configuration for the modules of this version of Sulfur',
      busy: 'Stop the servers and disconnect the clients before importing a configuration',
      clearBusy: 'Stop the servers and disconnect the clients before deleting the configuration',
      unknownModule: 'Unknown or non-configurable module: {id}'
    }
  },
  aiControl: {
    errors: {
      noInstances: 'Module without instances, unknown or disabled: {module}',
      cannotStart: 'Module {module} does not allow starting or stopping its instances from AI control',
      invalidSection: 'Invalid section name: {section}',
      notSwitchable: 'This module cannot be enabled or disabled: {module}',
      noUpdater: 'Update service unavailable',
      cannotInstall: 'Automatic installation is not possible here (app not installed, macOS or unsupported package)',
      notDownloaded: 'No update downloaded: check for it and download it first',
      noSimulator: 'The simulator is disabled: enable the simulator module',
      flowFormat: 'Invalid flow #{index}: object { id, name, nodes, wires } expected',
      tooManyFlows: 'At most {flows} flows and {nodes} nodes per flow',
      duplicateId: 'Duplicate id: {id}',
      unknownNodeType: 'Unknown node type: {type} (see list_flow_nodes)',
      unknownFlowFault: 'Node {node} refers to a fault missing from the fault table: {fault}',
      flowCode: 'Function node {node}: the AI is not allowed to write code ("Function nodes" AI control setting)',
      badWire: 'Invalid wire in flow {flow}: {source} → {target} (output {port})',
      invalidFault: 'Invalid fault #{index}: module and type expected, points of that module'
    }
  },
  modules: {
    problems: {
      invalid: 'invalid manifest: “{field}” field missing or incorrect',
      reservedId: 'identifier “{id}” is reserved by Sulfur',
      duplicateId: 'another module already uses the identifier “{id}”',
      apiMajor: 'written for module API {required}, incompatible with the API {current} of this version of Sulfur',
      apiTooNew: 'requires module API {required}; this version of Sulfur provides {current}: update Sulfur',
      appTooOld: 'requires Sulfur {required} or later (this is {current}): update Sulfur',
      unreadable: 'package unreadable: {file} missing or invalid ({message})',
      mismatch: 'the code of the package does not match its module.json ({file})',
      loadFailed: 'the module code could not be loaded: {message}',
      activateFailed: 'the module failed to start: {message}',
      rendererFailed: 'the module interface could not be loaded: {message}',
      archive: 'invalid archive: {message}',
      missingFile: 'file “{file}” missing from the package'
    }
  },
  logs: {
    activated: 'Module started (version {version})',
    deactivated: 'Module stopped',
    started: 'Log enabled (level {level})'
  },
  home: {
    name: 'Overview',
    description: 'What is running right now: servers, clients, sessions and endpoints',
    headline: 'Modular simulator of industrial and IT protocols',
    intro:
      'Sulfur simulates the servers and clients of the protocols found in automation and supervision: OPC UA, Modbus, Siemens S7, MQTT, SNMP, HTTP, NTP, Syslog… Test devices, supervision software and integrations without the real installation, and reproduce faults on demand.',
    steps: {
      start: {
        title: 'Create and start',
        text: 'Open a protocol, add as many simulated servers and clients as needed, then start them.'
      },
      simulate: {
        title: 'Simulate',
        text: 'Inject faults (delay, cut, error codes) and build node flows that drive the values.'
      },
      record: {
        title: 'Record',
        text: 'Follow the values of every module on charts and export them to CSV.'
      },
      save: {
        title: 'Save and share',
        text: 'Settings are saved automatically; export them to JSON to share a test setup.'
      },
      modules: {
        title: 'Choose modules',
        text: 'Enable or disable modules, by group or one by one, and install external modules.'
      }
    },
    groups: {
      tools: 'Work on the data points of every protocol module.',
      automation: 'Industrial protocols and PLCs.',
      it: 'Network services, messaging and supervision.',
      mcp: 'Simulated MCP servers, MCP client and MCP servers installed on this computer.'
    },
    stats: {
      active: 'Active modules',
      activeOf: 'of {count} · {instances} instance(s) created',
      servers: 'Running servers',
      serversHint: '{count} client session(s)',
      clients: 'Connected clients',
      clientsHint: 'To servers or devices',
      tools: 'Active tools',
      toolsHint: 'Simulator, trends, serial terminal…'
    },
    activeTitle: 'Running now',
    activeEmpty:
      'No server or client yet. Open a module, add a server or a client to it and start it: it will show up here with its endpoint.',
    activeStopped:
      '{count} instance(s) created, none running. Start a server or connect a client: it will show up here with its endpoint.',
    columns: {
      module: 'Module · instance',
      endpoint: 'Endpoint',
      activity: 'Activity'
    },
    open: 'Open {name}',
    target: 'Client target',
    running: '{count} running',
    instances: '{count} instance(s)',
    stopAll: 'Stop all',
    stopAllHint: 'Stop the {count} running instance(s) of every module',
    stopModule: 'Stop the instances of {name}',
    extends: 'Extends {names}',
    statusTitle: 'Module status',
    version: 'Sulfur {version} · module SDK {sdk}',
    license: 'Apache License 2.0 — © 2026 Maxime MALLET',
    repository: 'Source code and documentation'
  },
  info: {
    name: 'Information',
    description: 'IP addresses and system information of this PC',
    system: 'System',
    hostname: 'Computer name',
    os: 'Operating system',
    appVersion: 'Sulfur version',
    runtime: 'Electron / Node',
    ips: 'IP addresses of this PC',
    noIp: 'No external IPv4 address (PC offline?)',
    interfaces: 'Network interfaces',
    showInternal: 'Show internal interfaces',
    internal: 'internal',
    adapters: {
      edit: 'Edit',
      editTitle: 'Settings of {name}',
      needsAdmin: 'Run Sulfur as administrator to change network adapter settings.',
      states: {
        Up: 'Connected',
        Disconnected: 'Cable unplugged',
        Disabled: 'Disabled'
      },
      dhcp: 'DHCP',
      static: 'Static address',
      gateway: 'Gateway',
      dns: 'DNS',
      enabled: 'Adapter enabled',
      disabledHint:
        'A disabled adapter has no IP configuration; its settings are kept and resume when it is enabled again.',
      ipv4: 'IPv4 address',
      modes: {
        dhcp: 'Automatic (DHCP)',
        static: 'Static addresses'
      },
      address: 'IP address',
      mask: 'Mask',
      addAddress: 'Add an address',
      removeAddress: 'Remove this address',
      dnsModes: {
        auto: 'Automatic',
        manual: 'Manual'
      },
      dnsServers: 'DNS servers',
      dnsPlaceholder: 'e.g. 192.168.0.1, 8.8.8.8',
      noDnsHint: 'Without DHCP, no DNS server is received automatically: enter them if needed.',
      warning: 'Applying may cut current connections on this adapter, including remote access.',
      apply: 'Apply',
      confirm: 'Confirm?',
      cancel: 'Cancel',
      applied: 'Settings of {name} applied.'
    },
    errors: {
      notSupported: 'Changing network adapters is only available on Windows',
      notElevated: 'Administrator rights required: run Sulfur as administrator',
      unknownAdapter: 'Unknown network adapter: {name}',
      invalidAddress: 'Invalid IP address: {value}',
      invalidMask: 'Invalid mask: {value}',
      noAddress: 'Enter at least one IP address',
      duplicateAddress: 'Duplicate address: {value}',
      invalidGateway: 'Invalid gateway: {value}',
      gatewayOutside: 'Gateway {value} is not in the subnet of any address of the adapter',
      invalidDns: 'Invalid DNS server: {value}',
      applyFailed: 'Windows refused the change: {message}',
      powershell: 'PowerShell failed: {message}',
      timeout: 'PowerShell does not respond'
    }
  },
  'mcp-servers': {
    name: 'MCP servers',
    description: 'MCP servers installed on this computer: start, stop and test their tools'
  },
  mcpServers: {
    add: 'Add a server',
    list: 'Installed servers ({count})',
    empty: 'No server. Add one, or import those declared in your AI clients.',
    hint: 'Sulfur launches stdio servers (and HTTP servers with a launch command) and stops them when it quits. Each server has its own page in the MCP section.',
    open: 'Open the server page',
    remove: 'Remove',
    confirmRemove: 'Confirm removal',
    columns: {
      server: 'Server',
      target: 'Command or URL',
      tools: 'Tools',
      actions: 'Actions'
    },
    transports: {
      stdio: 'stdio (local command)',
      http: 'Streamable HTTP'
    },
    states: {
      running: 'Running',
      starting: 'Starting…',
      stopped: 'Stopped',
      error: 'Failed'
    },
    form: {
      name: 'Name',
      transport: 'Transport',
      timeout: 'Timeout (ms)',
      url: 'Server URL',
      token: 'Token (Bearer)',
      noToken: 'None',
      launch: 'Run a command before connecting (the server is stopped with Sulfur)',
      command: 'Command (executable)',
      cwd: 'Working directory',
      cwdDefault: "Default: Sulfur's",
      args: 'Arguments (one per line)',
      env: 'Environment variables (NAME=value, one per line)',
      commandHint:
        'Path of an executable (.exe), or a command on the PATH such as npx, uvx or node. Arguments are passed as is, without quotes.',
      autoStart: 'Start when Sulfur starts',
      save: 'Save',
      add: 'Add',
      cancel: 'Cancel'
    },
    import: {
      open: 'Import',
      title: 'Import from AI clients',
      hint: 'Servers declared in Claude Code, Claude Desktop, Cursor and VS Code on this computer. Their configuration is copied into Sulfur; the clients’ files are not changed.',
      none: 'No MCP server found in the AI clients of this computer.',
      already: 'already imported',
      import: 'Import ({count})',
      search: 'Search again'
    },
    server: {
      missing: 'This server no longer exists.',
      restart: 'Restart',
      serverInfo: 'Announced server',
      protocol: 'Protocol',
      pid: 'Process (PID)',
      since: 'Started at',
      config: 'Configuration',
      restartToApply: 'The server is running: restart it to apply your changes.',
      removeWarning: 'The server will be stopped and its configuration removed.',
      log: 'Server log',
      clearLog: 'Clear the log',
      emptyLog: 'No events. The server’s error output is shown here.'
    },
    log: {
      starting: 'Starting: {target}',
      started: 'Connected to {server} · {tools} tool(s)',
      stopped: 'Server stopped',
      exited: 'The server process exited (code {code})',
      notification: 'Notification {method}'
    },
    errors: {
      emptyName: 'Give the server a name',
      duplicateName: 'A server is already named "{name}"',
      noCommand: 'Give the command that launches the server',
      invalidUrl: 'Invalid URL: {url}',
      unknown: 'Unknown MCP server: {id}',
      alreadyStarted: 'The server is already running',
      notStarted: 'The server is not running'
    }
  },
  settings: {
    name: 'Settings',
    description: 'Language, appearance, modules, configurations and updates',
    tabs: {
      general: 'General',
      modules: 'Modules',
      aiControl: 'AI control',
      updates: 'Updates'
    },
    preferences: 'Preferences',
    language: 'Language',
    languageHint: 'Applies to the whole interface and to server and client messages.',
    theme: 'Theme',
    themeHint: 'By default, the theme follows the operating system setting.',
    startPage: 'Startup page',
    startPageHint: 'Page shown when Sulfur starts. Each module also remembers its last tab (server or client).',
    lastPage: 'Last page viewed',
    modules: 'Modules',
    moduleSwitch: {
      title: 'Enabled modules',
      hint: 'A disabled module disappears from the sidebar, is no longer loaded at startup and keeps its settings. A running module cannot be disabled: stop its servers and clients first.',
      summary: '{enabled} of {total} modules enabled',
      running: '{count} running',
      filter: 'Filter modules',
      show: 'Show',
      filters: {
        all: 'All',
        on: 'Enabled',
        off: 'Disabled'
      },
      noMatch: 'No module matches this filter.',
      disabled: 'Disabled',
      locked: 'Running: stop its servers and clients to disable it',
      extends: 'Extends {modules}',
      enableAll: 'Enable all',
      disableAll: 'Disable all',
      enable: 'Enable',
      disable: 'Disable',
      enableGroup: 'Enable every module of the {group} group',
      disableGroup: 'Disable every module of the {group} group (except running ones)',
      additional: 'Additional',
      rejected: 'Modules not loaded ({count})',
      logs: {
        title: 'Log',
        hint: 'Log of each module in a file: Info records the module activity (connections, requests, errors), Debug also records every action called and every event. Passwords and keys are masked; a file over 5 MB is archived (two archives kept).',
        option: 'Log: {level}',
        levels: { off: 'Off', info: 'Info', debug: 'Debug' },
        label: 'Log of module {name}',
        open: 'Open log',
        clear: 'Clear log',
        folder: 'Logs folder:',
        openFolder: 'Open',
        active: '{count} active log(s)'
      },
      api: 'Accepted modules: SDK {min} to {max}'
    },
    externalModules: {
      title: 'External modules',
      sdk: {
        label: 'Accepted module SDK',
        hint: 'Packages built with @azerxim/sulfur-sdk {major}.x, up to version {max}, are accepted. A package built with a newer SDK is refused: update Sulfur.'
      },
      hint: 'Built with the Sulfur SDK, installed from a .sulfur-module package or copied into the packages folder; taken into account with Refresh or at the next start.',
      enable: 'Load the external modules',
      warning:
        'Packages are not signed: an external module runs with the rights of Sulfur. Only install modules you wrote yourself or from a source you trust.',
      folder: 'Packages folder:',
      open: 'Open',
      reload: 'Refresh',
      reloadHint:
        'Read the packages again (added, updated or removed) without restarting Sulfur; the interface is reloaded',
      reloadNeeded: 'Refresh the external modules to apply this choice.',
      install: 'Install a package…',
      installTitle: 'Install a module package',
      packageFiles: 'Sulfur module package',
      installed: 'Installed packages',
      none: 'No package installed.',
      notLoaded: 'Not loaded',
      loadedBadge: 'Loaded',
      unknownAuthor: 'author not specified',
      by: 'by {author}',
      extends: 'extends {modules}',
      remove: 'Remove',
      confirmRemove: 'Remove {name}',
      cancel: 'Cancel',
      installedOk: '{name} {version} installed. Check Load the external modules, then Refresh, to use it.',
      removedOk: '{name} removed.',
      confirm: {
        title: 'Install {name}?',
        id: 'Identifier',
        version: 'Version',
        author: 'Author',
        extends: 'Extends',
        content: 'Content',
        files: '{count} file(s), {size}',
        current: 'Installed version',
        warning:
          'This package is not signed and Sulfur cannot check where it comes from. Once loaded, its code runs with the rights of Sulfur (files, network). Install it only if you wrote it yourself or trust its author.',
        install: 'Install',
        update: 'Update to {version}',
        replace: 'Replace version {version}'
      }
    },
    pages: 'Application',
    themes: {
      dark: 'Dark',
      light: 'Light',
      system: 'System'
    },
    themeDescriptions: {
      dark: 'Dark interface',
      light: 'Light interface',
      system: 'Follows the operating system setting (default)'
    },
    configurations: {
      title: 'Configurations',
      hint: 'Module settings are saved automatically. Export them to a JSON file to share a test setup, or import one (servers stopped and clients disconnected).',
      export: 'Export…',
      import: 'Import…',
      clear: 'Delete all…',
      clearConfirm: 'Delete permanently',
      cancel: 'Cancel',
      clearWarning:
        'The settings of every module will be deleted and replaced by the default values, including the kept configurations of modules that are not installed. Export them first to keep them.',
      cleared: 'Configuration of all modules deleted',
      clearedKept: 'Kept configurations deleted: {modules}',
      exportTitle: 'Export the Sulfur configuration',
      importTitle: 'Import a Sulfur configuration',
      exported: 'Configuration exported to {path}',
      imported: 'Configuration imported from {path}',
      exportedKept: 'The file also contains the kept configurations of modules that are not installed: {modules}',
      kept: 'Configurations kept for modules that are not installed, applied once they are installed and loaded: {modules}',
      ignored: 'Ignored sections (invalid or reserved identifier, incorrect content): {modules}'
    },
    aiControl: {
      title: 'MCP control server',
      running: 'Running · {requests} request(s) · {sessions} session(s)',
      stopped: 'Stopped',
      enabled: 'AI control',
      enabledHint:
        'MCP server (Model Context Protocol, Streamable HTTP) that lets an AI such as Claude read and write the data points of active modules and inject faults into them. Restarted when Sulfur starts.',
      address: 'Listen address',
      addressHint: 'Interface, port and path. The server restarts if you change them while it runs.',
      host: 'Listen interface',
      port: 'Port (TCP)',
      path: 'Path',
      token: 'Token (Bearer)',
      tokenHint: 'Required from clients when set. Essential if the server listens beyond this computer.',
      noToken: 'None: open local access',
      generateToken: 'Generate a token',
      allowWrite: 'Writing data points',
      allowWriteHint: 'write_point tool: the AI can change the values of writable points.',
      allowFaults: 'Fault injection',
      allowFaultsHint:
        'inject_fault, list_faults and clear_faults tools: the AI can cause delays, cuts and errors in modules. They add to the simulator’s faults and are cleared when the server stops.',
      allowManage: 'Instance and configuration management',
      allowManageHint:
        'list_instances, create_instance, set_instance_config, start_instance, stop_instance, remove_instance, export_config and import_config tools: the AI can create, configure, start and stop the servers and clients of the modules, and replace the whole configuration.',
      allowAdmin: 'Modules and updates',
      allowAdminHint:
        'list_all_modules, set_module_enabled and check_update, download_update, install_update tools: the AI can enable or disable modules and install an update (Sulfur restarts).',
      allowFlows: 'Simulator flows',
      allowFlowsHint:
        'list_flow_nodes, get_flows, set_flows, deploy_flows, stop_flows, restart_flows, trigger_flow_node and get_flow_debug tools: the AI can edit, deploy and run the simulator flows, and its fault table.',
      allowFlowCode: 'Function nodes',
      allowFlowCodeHint:
        'The AI can add or change function nodes. Their JavaScript code runs inside Sulfur without real isolation: only enable this for a trusted AI.',
      securityHint:
        'Requests from a web page whose origin is not local are rejected. The token is not part of the configuration export.',
      connectTitle: 'Connect an AI client',
      claudeCode: 'Claude Code',
      jsonConfig: 'Other clients (JSON configuration)',
      connectHint:
        'Turn AI control on, then add the server to your AI client. The token, if any, is included: do not share these lines.',
      faultsTitle: 'Faults injected by the AI ({count})',
      fault: 'Fault',
      module: 'Module',
      details: 'Settings and points',
      until: 'Ends',
      untilCleared: 'until cleared',
      clearFault: 'Clear this fault',
      clearAll: 'Clear all',
      noFault: 'No injected fault.',
      scopeTitle: 'Access given to the AI',
      faultTypes: 'Available faults',
      points: 'Points',
      noModule: 'No active module publishes data points.',
      log: 'Log',
      clearLog: 'Clear the log',
      emptyLog: 'No events.'
    },
    updates: {
      title: 'Updates',
      hint: 'New versions are published as GitHub releases.',
      autoCheck: 'Check for updates automatically',
      autoCheckHint: 'At startup, then every 6 hours.',
      current: 'Installed version: v{version}',
      unsupported: 'Updates are only available in the installed application.',
      check: 'Check now',
      checking: 'Checking for updates…',
      upToDate: 'Sulfur is up to date',
      checkedAt: 'Version {version} · last checked {time}',
      errorTitle: 'Checking for updates failed',
      source: 'Source',
      openReleases: 'GitHub releases',
      available: 'Version {version} is available.',
      download: 'Download and install',
      openDownload: 'Open the download page',
      macHint: 'On macOS, download the new version from its release page and replace the application.',
      releaseNotes: 'Release notes',
      downloadingTitle: 'Downloading version {version}…',
      downloadingHint: 'You can keep using Sulfur during the download.',
      downloaded: 'Version {version} is ready to install.',
      downloadedHint: 'Otherwise, it will be installed when Sulfur closes.',
      install: 'Restart and install',
      notes: {
        title: 'Release notes',
        versions: 'Versions',
        refresh: 'Refresh',
        loading: 'Loading the GitHub releases…',
        empty: 'No published release.',
        installed: 'Installed',
        newer: 'New',
        github: 'Open the release on GitHub',
        unreachable: 'The GitHub releases could not be read: {message}',
        rateLimited: 'GitHub temporarily limits the requests: try again later.'
      }
    }
  }
}
