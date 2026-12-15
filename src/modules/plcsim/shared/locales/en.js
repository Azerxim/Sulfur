export default {
  plcsim: {
    name: 'PLCSim Advanced',
    description: 'S7-1500 virtual PLCs of S7-PLCSIM Advanced (Windows)',
    windowsOnly:
      'S7-PLCSIM Advanced only runs on Windows: its API is a native Windows library (.NET Framework and C++) that Linux and macOS cannot load, even with the DLLs. This module is therefore not available on this system. The Siemens S7 module can reach a PLCSim Advanced instance of another PC over the network (PUT/GET).',
    tabs: {
      config: 'Configuration',
      variables: 'Variables',
      bulk: 'Bulk'
    },
    connection: {
      openCount: '{count} Runtime Manager(s) connected · API {version}',
      failed: 'Failed',
      autoConnectShort: 'On startup',
      removeRemote: 'Remove this remote PC',
      addRemote: 'Add a remote PC',
      instanceCount: 'Instances',
      title: 'Simulation Runtime API',
      connected: 'Connected · API {version}',
      loading: 'Loading the API…',
      apiPath: 'API folder or DLL (Siemens.Simatic.Simulation.Runtime.Api)',
      auto: 'Automatic: latest version in {path}',
      autoConnect: 'Connect when Sulfur starts',
      mode: 'Runtime Manager',
      modes: {
        local: 'This PC',
        remote: 'Remote PC'
      },
      remoteHost: 'Remote PC (IP address or name)',
      remotePort: 'Port',
      remoteComputer: 'Remote PC',
      remoteVersion: 'Runtime Manager {version}',
      remoteHint:
        'On the remote PC, open the Runtime Manager port in the PLCSIM Advanced control panel ("Runtime Manager Port", {port} by default) and allow it through its firewall. The instances listed and controlled are then those of the remote PC.',
      noApi:
        'S7-PLCSIM Advanced is not installed on this PC: enter the folder containing the API DLLs (Siemens.Simatic.Simulation.Runtime.Api.x64.dll), copied from the API folder of a PC where it is installed ({path}\\<version>). Use the same version as the remote PC.',
      dll: 'DLL',
      runtime: 'Runtime Manager',
      runtimeAvailable: 'Available',
      runtimeMissing: 'Unavailable: start S7-PLCSIM Advanced (or its Runtime Manager)',
      networkMode: 'Network mode',
      storage: 'Instance storage',
      hint: 'S7-PLCSIM Advanced must be installed with a valid license. The API is loaded by Windows PowerShell 5.1 (.NET Framework), launched in the background.',
      softbusHint:
        'In Softbus mode, the instances can only be reached by TIA Portal on this PC. To reach them with the Siemens S7 client (PUT/GET), switch PLCSIM Advanced to TCP/IP mode in its control panel.'
    },
    networkModes: {
      Softbus: 'Softbus (local)',
      TCPIPSingleAdapter: 'TCP/IP (one adapter)',
      TCPIPMultipleAdapter: 'TCP/IP (several adapters)',
      UnknownState: 'Unknown'
    },
    instances: {
      remotePc: 'Remote PC',
      pc: 'PC',
      title: 'Instances ({count})',
      notConnected: 'Connect to the API to list the virtual PLCs.',
      cpu: 'CPU',
      ip: 'IP addresses',
      actions: 'Actions',
      confirm: 'Confirm?',
      none: 'No registered instance. Create one below, then download a project to it from TIA Portal.',
      newName: 'New instance',
      cpuType: 'CPU type',
      create: 'Create',
      hint: 'A new instance is empty: once powered on, download the program from TIA Portal (PLCSIM Advanced interface). Click a row to choose the instance whose variables are shown below.',
      ipTitle: 'IP address of {name}',
      interface: 'Interface',
      address: 'IP address',
      mask: 'Subnet mask',
      gateway: 'Gateway',
      ipNeedsPower: 'Power the instance on first',
      applyIp: 'Apply'
    },
    states: {
      Off: 'Off',
      Booting: 'Booting',
      Stop: 'STOP',
      Startup: 'Startup',
      Run: 'RUN',
      Freeze: 'Frozen',
      ShuttingDown: 'Shutting down',
      Hold: 'Hold',
      InvalidOperatingState: 'Invalid state'
    },
    operations: {
      powerOn: 'Power on',
      powerOff: 'Power off',
      run: 'RUN',
      stop: 'STOP',
      memoryReset: 'Memory reset',
      unregister: 'Delete'
    },
    variables: {
      loaded: '{count} tags in the table',
      loadedTruncated: '{count} tags in the table (arrays truncated)',
      views: {
        list: 'List',
        tree: 'Tree'
      },
      title: 'Variables of {name}',
      titleNone: 'Variables',
      noInstance: 'Choose a powered instance to read its variables.',
      address: 'Address (inputs, outputs, markers)',
      label: 'Label',
      labelPlaceholder: 'Optional',
      watch: 'Monitor',
      addressHint:
        'Writing the inputs (I) of the virtual PLC simulates the process. Data blocks are reached by the name of their variables, from the tag table.',
      load: 'Read the tag table',
      reload: 'Read the tag table again',
      hmiOnly: 'Only the variables accessible from HMI',
      filter: 'Filter by name',
      needsPower: 'The tag table can be read once the instance is powered on.',
      location: 'Location',
      truncated: 'First {count} variables out of {total}: refine the filter.',
      empty: 'No variable: download a program from TIA Portal to the instance.'
    },
    bulk: {
      sources: {
        regex: 'Regular expression',
        csv: 'CSV file'
      },
      csv: {
        import: 'Import a CSV…',
        importTitle: 'Values to write (CSV)',
        export: 'Export to CSV ({count})',
        exportTitle: 'Export the tags (CSV)',
        exported: '{count} tags exported to {path}',
        summary: '{rows} rows · {known} to write · {unknown} unknown',
        replace: 'Import another CSV…',
        clear: 'Remove the file',
        operation: 'Each tag in the file receives the value given on its row.',
        exportShort: 'Export to CSV',
        none: 'Import a CSV file to show the values to write.',
        empty: 'The file contains no rows.',
        hint: 'One row per tag: name then value (separator ; , or tab). With a header, the Name and Value columns are used: an exported file can be edited and imported again.',
        missingValue: 'Missing value',
        unknownTag: 'Tag not in the table'
      },
      title: 'Bulk edit · {name}',
      titleNone: 'Bulk edit',
      pattern: 'Regular expression (tag names)',
      allTypes: 'All types',
      caseSensitive: 'Match case',
      noPattern: 'Enter a regular expression to select tags',
      matchCount: '{count} tags',
      clear: 'Clear the expression',
      steps: {
        select: 'Tags',
        operation: 'Operation',
        preview: 'Preview'
      },
      operation: 'Operation',
      operations: {
        set: 'Write a value',
        toggle: 'Invert (Booleans)',
        add: 'Add (numeric)'
      },
      delta: 'Value to add',
      valuePlaceholder: 'Value, e.g. 0, true, $1',
      deltaPlaceholder: 'Value to add, e.g. 1, -10, 0.5',
      ready:
        '{count} tags of {instance} will be changed. Current values are read before writing, so the change can be undone.',
      armed: 'Click again to write {count} tags to {instance} (Esc to cancel).',
      nothing: 'No tag to change.',
      needsDelta: 'Enter a number to add.',
      cancel: 'Cancel',
      apply: 'Apply ({count})',
      confirm: 'Confirm ({count})?',
      hints: {
        set: 'The value can reuse the groups captured by the expression: $1 to $99, $<name> (named group), $& (whole match), $$ ($ sign). Tags whose type does not fit the value are reported as errors.',
        toggle: 'Each Boolean tag takes the inverse of its current value; other tags are skipped.',
        add: 'The value (negative to subtract) is added to the current value of numeric tags; integers are rounded, Booleans and strings skipped.'
      },
      read: 'Read values',
      watch: 'Monitor the {count} tags',
      unwatch: 'Stop monitoring the {count} tags',
      watchShort: 'Monitor',
      unwatchShort: 'Stop monitoring ({count})',
      filter: 'Filter the preview',
      filters: {
        all: 'All',
        change: 'To change',
        unchanged: 'Unchanged',
        skipped: 'Skipped',
        written: 'Written',
        error: 'Errors'
      },
      current: 'Current value',
      next: 'New value',
      status: 'Result',
      skipped: 'Skipped (type)',
      written: 'Written',
      unchanged: 'Unchanged',
      inverted: 'inverted',
      empty: 'No tag matches the expression.',
      loadFirst: "Read the instance's tag table to select tags.",
      shown: '{count} of {total} shown',
      more: 'Show {count} more',
      instances: {
        label: 'Also write to the other powered-on instances ({count})',
        hint: 'Tags are addressed by name on every powered-on instance, on all connected PCs; Toggle and Add start from each instance’s own value. The preview shows the values of {instance}.',
        none: 'No other powered-on instance.',
        ready:
          '{count} tags will be changed on {instances} powered-on instances. Current values are read before writing: the change can be undone.',
        armed: 'Click again to write {count} tags to {instances} instances (Esc to give up).',
        written: 'Written to {count} instances',
        failed: 'Failed on {count} of {total} instances',
        failure: '{instances}: {message}'
      }
    },
    tree: {
      more: 'Show more ({count} left)',
      array: 'array · {count} elements',
      count: '{count} tags',
      pick: 'Pick',
      pickHint: 'Select this node in the regular expression'
    },
    regex: {
      help: 'Help',
      toggle: 'Help writing the expression',
      modes: {
        cheatsheet: 'Cheat sheet',
        wildcards: 'Wildcards',
        browse: 'Browse'
      },
      syntax: 'Syntax (click to add)',
      examples: 'Examples (click to use)',
      insert: 'Add at the end of the expression',
      use: 'Use',
      tokens: {
        start: 'start of the name',
        end: 'end of the name',
        any: 'any character',
        dot: 'a dot (member separator)',
        anything: 'any text',
        digits: 'a number',
        range: 'a digit from 0 to 9',
        group: 'captured group, reused as $1, $2…',
        named: 'named group, reused as $<n>',
        or: 'either one',
        index: 'array index, e.g. [3]',
        not: 'unless followed by…'
      },
      samples: {
        motors: 'Speed of each motor (number in $1)',
        startStop: 'All Start and Stop members',
        block: 'All tags of the DB_Valves block',
        elements: 'Array elements',
        except: 'Everything but spare tags (Spare)'
      },
      cheatsheetHint:
        'Without ^ and $, the expression can match any part of the name. Escape . [ ] ( ) with \\ to search for them literally.',
      wildcard: 'Wildcard pattern',
      wildcardHint: '* stands for any text, ? for one character; each becomes a group ($1, $2…).',
      converted: 'Expression:',
      generalize: 'Replace numbers with (\\d+) (all numbered siblings)',
      browseHint:
        '"Pick" on a block, structure or array selects everything it contains; on a tag, the tag alone (or its numbered siblings).',
      browseEmpty: 'Read the tag table first.'
    },
    presets: {
      choose: 'Presets…',
      none: 'No preset',
      name: 'Preset name',
      save: 'Save',
      saveHint: 'Saves the expression, type, operation and value (replaces a preset with the same name)',
      delete: 'Delete the preset'
    },
    undo: {
      last: 'Last change: {operation} on {count} tags of {instance} at {time}',
      lastMany: 'Last change: {operation} on {count} tags of {instances} instances at {time}',
      action: 'Undo',
      confirm: 'Confirm undo?',
      done: '{count} tags are back to their previous value.'
    },
    watches: {
      pollEvery: 'Read every',
      instance: 'Instance',
      variable: 'Variable',
      none: 'No monitored variable. Add one from the variables of an instance.',
      hint: 'Monitored variables are published as points for the simulator (flows) and the trends; they are kept when Sulfur restarts.'
    },
    runtimeErrors: {
      IsEmpty: 'No program loaded: download a project from TIA Portal to the instance first',
      NotUpToDate: 'The tag table is not up to date',
      DoesNotExist: 'This variable does not exist in the tag table',
      IndexOutOfRange: 'Address outside the memory of the instance',
      TypeMismatch: 'The type does not match the variable',
      SignalTypeMismatch: 'The type does not match the variable',
      LicenseNotFound: 'No S7-PLCSIM Advanced license found',
      NoLicenseAvailable: 'No S7-PLCSIM Advanced license available',
      WarningTrialModeActive: 'Trial mode active (no license)',
      RuntimeNotAvailable: 'Runtime Manager unavailable: start S7-PLCSIM Advanced',
      InstanceNotRunning: 'The instance is not powered on',
      NotRunning: 'The instance is not powered on',
      InvalidOperatingState: 'Operation not allowed in the current state of the instance',
      AlreadyExists: 'An instance with this name already exists',
      LimitReached: 'Maximum number of instances reached',
      NotAllowed: 'Operation not allowed',
      AccessDenied: 'Access denied',
      Timeout: 'The operation did not complete in time',
      InterfaceRemoved: 'The instance no longer exists',
      WrongArgument: 'Invalid argument',
      ApiNotInitialized: 'API not initialized',
      StoragePathAlreadyInUse: 'The storage folder is already used by another instance',
      AnotherVariantOfPlcsimRunning: 'Another variant of PLCSIM is running',
      NotSupported: 'Not supported by this instance',
      ConnectionError: 'no Runtime Manager reachable at this address and port'
    },
    errors: {
      nothingToUndo: 'No bulk change to undo',
      windowsOnly: 'S7-PLCSIM Advanced is only available on Windows',
      apiNotFound:
        'Simulation Runtime API not found in {path}: install S7-PLCSIM Advanced, or enter the folder containing its DLLs (Siemens.Simatic.Simulation.Runtime.Api.x64.dll)',
      missingHost: 'Enter the IP address or name of the remote PC',
      invalidPort: 'Invalid port: {value}',
      unknownHost: 'Remote PC not found: {host}',
      remoteConnect:
        'Cannot connect to the Runtime Manager of {target}: {message}. Check that its port is open in the PLCSIM Advanced control panel and allowed by the firewall.',
      remoteLost: 'Connection to the Runtime Manager of {target} lost',
      pathNotFound: 'Path not found: {path}',
      startTimeout: 'The API did not answer within 60 s',
      apiLoad: 'Loading the API failed: {message}',
      spawn: 'Windows PowerShell could not be started: {message}',
      bridgeExited: 'The connection to the API stopped (code {code}): {detail}',
      notConnected: 'Not connected to the API',
      callTimeout: 'No answer from the API to “{method}” after {timeout} ms',
      unknownInstance: 'Unknown instance: {name}',
      instanceOff: 'Instance {name} is powered off',
      emptyName: 'Enter a name for the instance',
      duplicateName: 'An instance named {name} already exists',
      unknownOperation: 'Unknown operation: {operation}',
      invalidIp: 'Invalid {field}: {value}',
      noInstance: 'Choose an instance',
      emptyTag: 'Enter the name of the variable',
      areaOnly: '{address}: only inputs (I), outputs (Q) and markers (M) can be reached by address',
      minPoll: 'Minimum interval: 100 ms',
      unknownWatch: 'Unknown monitored variable',
      invalidRegex: 'Invalid regular expression: {message}',
      boolOnly: 'Only Boolean tags can be inverted',
      numericOnly: 'Only numeric tags can be incremented'
    }
  }
}
