import plus from './plus/en'

export default {
  s7: {
    // Textes de S7CommPlus (s7.plus.*).
    ...plus,
    name: 'Siemens S7',
    description: 'Simulated S7 PLC and S7 client: S7comm (S7-300/400/1200/1500) and S7CommPlus (S7-1200/1500, TLS)',
    tabs: { server: 'PLC' },
    address: 'Address',
    stringLength: 'String length',
    areas: {
      I: 'Inputs (I)',
      Q: 'Outputs (Q)',
      M: 'Markers (M)',
      DB: 'Data block (DB)'
    },
    pduSizes: {
      240: '240 (S7-300)',
      480: '480 (S7-400 / 1200)',
      960: '960 (S7-1500)'
    },
    cpu: {
      state: 'CPU',
      states: { run: 'RUN', stop: 'STOP', unknown: 'unknown' }
    },
    identity: {
      orderCode: 'Order number',
      version: 'Firmware',
      moduleName: 'Module name',
      moduleType: 'Module type',
      serialNumber: 'Serial number',
      plantId: 'Plant identification',
      copyright: 'Copyright'
    },
    server: {
      plus: {
        title: 'S7CommPlus (S7-1200 / S7-1500)',
        enabled: 'Also serve S7CommPlus on this port (TLS 1.3, symbolic access)',
        certificate: 'CPU certificate (SHA-256):',
        hint: 'S7CommPlus clients (TIA Portal, HMIs, the Sulfur client) connect to the same port with the “SIMATIC-ROOT-HMI” or “-ES” TSAP, on the same blocks and values. Symbols: "<DB name>".<point name> for data blocks, <point name> for the I, Q and M areas; a dotted name creates a structure. A point whose name contains “[”, “]” or quotes is not served over S7CommPlus.',
        passwordHint: 'The password gives full access; it is stored in clear text in the PLC configuration.'
      },
      optimized: 'Optimized',
      optimizedHint: 'Optimized block: symbolic access only (S7CommPlus), refused over S7comm as on a real CPU',
      countHint: 'Number of array elements (empty: single value); values separated by commas',
      title: 'Simulated PLC',
      running: 'Running · {count} connection(s)',
      host: 'Listening interface',
      port: 'Port',
      pduSize: 'Maximum PDU size',
      readOnly: 'Write protection (writes and stop / start refused)',
      hint: 'Standard port: 102 (often used on Windows by Siemens services, administrator rights required on Linux). Clients connect with any rack and slot. In STOP, the point simulation is paused.',
      memory: 'Memory',
      dbNumber: 'DB number',
      dbSize: 'Size (bytes)',
      dbNamePlaceholder: 'Optional',
      addDb: 'Data block',
      identity: 'CPU identification',
      identityHint:
        'Returned to the clients that read the system status lists (SZL 0x0011 and 0x001C), for example to display the CPU information.',
      points: 'Simulated points ({count})',
      noPoint: 'No point. Add one to simulate a value at an address of the memory.'
    },
    explorer: {
      title: 'Memory explorer',
      zone: 'Area',
      start: 'Start byte',
      previous: 'Previous page',
      next: 'Next page',
      size: '{size} bytes',
      hint: 'Raw PLC memory, refreshed continuously. Highlighted bytes belong to a point; click a byte to change it (hexadecimal 0x.. or decimal).',
      notRunning: 'Start the PLC to explore its memory.',
      cellTitle: '{offset} · {name} ({type}) = {value}'
    },
    activity: {
      protocol: 'Protocol',
      clients: 'Connected clients ({count})',
      client: 'Client',
      requests: 'Requests',
      since: 'since {time}',
      noClient: 'No client connected',
      serverStopped: 'PLC stopped',
      log: 'Log',
      clearLog: 'Clear the log',
      noEvent: 'No event'
    },
    client: {
      protocolLocked: 'Protocol of the current connection: disconnect to change it',
      protocolHints: {
        s7comm:
          'Absolute addresses (DB1.DBD0, MW10…): S7-300 / 400 / 1200 / 1500 with PUT/GET access, non-optimized DBs',
        s7plus:
          'Symbolic access ("Process".Temperature) over TLS 1.3: S7-1500 from firmware V2.9, S7-1200 from V4.5, no PUT/GET'
      },
      connectedTo: 'Connected to {endpoint} · TSAP {tsap} · PDU {pdu}',
      host: 'PLC address',
      pduSize: 'Requested PDU',
      timeout: 'Timeout (ms)',
      addressing: 'Addressing',
      addressingModes: {
        rackSlot: 'Rack and slot',
        tsap: 'TSAP'
      },
      localTsap: 'Local TSAP',
      remoteTsap: 'Remote TSAP',
      rack: 'Rack',
      slot: 'Slot',
      connectionType: 'Connection type',
      connectionTypes: {
        PG: 'PG (programming device)',
        OP: 'OP (operator panel)',
        S7Basic: 'S7 basic'
      },
      hint: 'Usual slot: 2 for an S7-300, 1 (or 0) for an S7-1200 / 1500. On S7-1200 / 1500, enable PUT/GET access and use data blocks with standard (non optimized) access.',
      cpu: 'CPU',
      identify: 'Read the identification',
      identifyHint: 'Order number, firmware, module name and serial number read from the system status lists (SZL).',
      readState: 'Read the state',
      confirm: 'Confirm?',
      hotStart: 'Warm restart',
      coldStart: 'Cold restart',
      controlHint: 'Changes the operating state of the real PLC: a second click confirms.',
      io: 'Read / write',
      label: 'Label (monitoring)',
      labelPlaceholder: 'Optional',
      watch: 'Monitor',
      watchHint: 'Reads this address periodically and publishes it as a point for the simulator and the trends',
      writeValue: 'Value to write ({type})',
      raw: 'Raw bytes',
      byteCount: 'Bytes',
      writeBytes: 'Bytes to write from the start byte (hexadecimal, separated by spaces)',
      rawHeader: '{zone} · bytes {from} to {to} · {time}',
      pollEvery: 'Read every',
      noWatch: 'No monitored address. Enter an address and click Monitor.'
    },
    returnCodes: {
      1: 'Hardware fault',
      3: 'Access denied',
      5: 'Address out of range',
      6: 'Data type not supported',
      7: 'Data type inconsistent',
      10: 'Object does not exist',
      unknown: 'unknown code',
      format: 'Error {code}: {message}'
    },
    headerErrors: {
      33028: 'Function not supported',
      33796: 'Service not supported or protocol error',
      34048: 'PDU size exceeded',
      54786: 'Protection: operation not allowed (password or protection level)'
    },
    log: {
      plusDisabled: 'S7CommPlus connection from {remote} refused: S7CommPlus is disabled',
      started: 'PLC started on {endpoint}',
      stopped: 'PLC stopped',
      connected: 'Connection from {remote}',
      disconnected: 'Disconnection of {remote}',
      invalidFrame: 'Invalid frame from {remote} ({message}): connection closed',
      write: '{remote} wrote {count} byte(s) at {address}',
      writeRefused: '{count} write(s) from {remote} refused',
      controlRefused: 'Stop / start request from {remote} refused (write protection)',
      faultCut: 'Connection from {ip} refused (injected fault: connection cut)',
      faultCutAll: 'Connections closed (injected fault: connection cut)',
      cpu: {
        run: 'CPU switched to RUN',
        stop: 'CPU switched to STOP',
        runBy: 'CPU switched to RUN by {remote}',
        stopBy: 'CPU switched to STOP by {remote}'
      }
    },
    errors: {
      invalidCount: 'Number of array elements between 0 and {max}',
      invalidAddress: 'Invalid S7 address: {address} (examples: DB1.DBX0.0, DB1.DBW2, MW10, I0.1, QB0)',
      invalidBit: 'Invalid bit number (0 to 7): {address}',
      invalidDb: 'Invalid data block number (1 to 65535): {address}',
      unknownType: 'Unknown data type: {type}',
      boolNeedsBit: 'A Bool needs a bit address (for example {address}.0)',
      typeNeedsByte: 'Type {type} needs a byte address, without a bit number',
      shortData: 'Type {type} needs {count} byte(s)',
      missingHost: 'Enter the PLC address',
      invalidPort: 'Invalid port (1 to 65535)',
      invalidTsap: 'Invalid TSAP (4 hexadecimal digits, for example 01.00 or 0102)',
      invalidRack: 'Invalid rack (0 to 7)',
      invalidSlot: 'Invalid slot (0 to 31)',
      connectTimeout: 'No answer from the PLC after {timeout} ms',
      connectionRefused: 'Connection refused by {host}:{port}',
      responseTimeout: 'No response after {timeout} ms',
      closedDuringHandshake: 'The PLC closed the connection during the negotiation',
      isoRefused: 'ISO connection refused (remote TSAP {tsap}): check the rack and slot',
      closed: 'Connection closed by the PLC',
      disconnected: 'Disconnected',
      header: 'S7 error {code}: {message}',
      szl: 'The PLC refused to read system status list {id}',
      unknownArea: 'Unknown memory area: {area}',
      invalidRange: 'Invalid start address or size',
      invalidByte: 'Invalid byte (0 to 255): {value}',
      noValues: 'No value to write',
      minPoll: 'Minimum polling interval: 50 ms',
      unknownWatch: 'Unknown monitored item',
      invalidAreaSize: 'Invalid size of area {area} (1 to {max} bytes)',
      invalidDbNumber: 'Invalid data block number (1 to 65535)',
      duplicateDb: 'Data block DB{number} is defined twice',
      invalidDbSize: 'Invalid size of DB{number} (1 to {max} bytes)',
      emptyPointName: 'A point has no name',
      pointAddress: 'Point “{name}”: {message}',
      pointUnknownDb: 'Point “{name}”: DB{db} does not exist',
      pointOutOfRange: 'Point “{name}”: {address} is outside the memory ({size} bytes)',
      portInUse: 'Port {port} is already in use',
      unknownPoint: 'Unknown point',
      invalidCpuState: 'Invalid CPU state'
    }
  }
}
