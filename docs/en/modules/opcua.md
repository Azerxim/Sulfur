# OPC UA module

[Documentation](../README.md) · [All modules](../README.md#modules) · **English** · [Français](../../fr/modules/opcua.md)

- **Multiple instances**: as many servers and clients as needed, each in its own tab, with its name
  and settings; none exists at first. A stopped instance can be renamed or removed. Those of an
  earlier version become "Server 1" and "Client 1".

- **Server**: simulated variables (sine, ramp, random, toggle, static) exposed under `Objects`.
  Default endpoint: `opc.tcp://localhost:4840/UA/Sulfur`. A String variable receives the generated
  value as text.
  - **Folders**: variables, methods and alarms can be placed in an optional folder (`Line1/Motor`,
    levels separated by `/`), NodeId `ns=1;s=Line1.Motor.<name>` (`ns=1;s=<name>` without a folder).
    Folders are created and removed automatically, even while the server runs, and the events of their
    alarms reach the Server object. A name is only unique within its folder and cannot be the name of
    a sibling subfolder; a "variables" method reads and writes the variables of its own folder first.
    Variable points are named by their path (`Line1/Motor/Speed`). The root folder of earlier versions
    becomes the start of each item's path: their NodeIds (`ns=1;s=Simulation.Temperature`) do not
    change;
  - **Arrays** (fixed size, elements simulated with a phase shift) and **structured types**
    (ExtensionObject, `Name:Type` fields, `[]` for an array). A field can be of another structured
    type (nested structures, without cycles) or an array of structures; a variable can be an array of
    structures (JSON input `[{…}, {…}]`). Simulating a structure applies the generator to each numeric
    field, phase-shifted from one field to the next, toggles booleans and leaves strings unchanged;
  - **methods** with input / output arguments, of a base or structured type: echo, read / write of the variables of the same name,
    or failure with a chosen status code;
  - acknowledgeable **limit alarms** (ExclusiveLimitAlarmType: HighHigh, High, Low, LowLow), and
    **events** raised on demand;
  - **history**: historized variables keep their last 10,000 values (HistoryRead);
  - **NodeSet2 XML import**: the types and nodes of the file are added to the address space; required
    companion models shipped with node-opcua (DI, Machinery…) are loaded automatically. Imported files
    are saved with the configuration.

  Variables, methods and alarms can be edited while the server is running; structured types and
  imported models are loaded at start.
- **Client**: connects to any OPC UA server, browses the address space, reads/writes (arrays and
  structures included, as JSON) and monitors values in real time (subscriptions). A structure is
  edited field by field, nested structures and arrays included. Server-specific structures (Siemens
  S7-1500 PLC UDTs, model types) are decoded from the server's type descriptions; if automatic
  loading fails, the descriptions are read again as OPC UA 1.03 (binary dictionary) then 1.04
  (DataTypeDefinition). As a last resort, the value is rebuilt from the member variables exposed under
  the variable (and written member by member, not atomically), along with the reason decoding failed.
  It also calls methods, reads history, receives events and alarms and acknowledges them. A selected folder can be monitored at
  once: "Monitor folder" subscribes to all its variables and those of its subfolders (at most 1,000,
  10 levels deep), "Stop monitoring folder" removes them. Monitored nodes are shown and published under
  their path. Each piece of information about the selected node (NodeId, BrowseName, path, value,
  type…) can be copied in one click, or all at once with "Copy"; so can the NodeId of a monitored node. A monitored structure is shown
  with one line per field (nested structures and arrays of structures included, collapsible). The
  **Changes** card lists the initial value of each monitored variable, then each value change (one per
  modified field of a structure: `Motor.position.x: 1 → 2`) or status change, with filter, pause and
  copy; the last 1,000 are kept, even when switching pages.
- **Security** (server and client):
  - `None`, `Sign`, `SignAndEncrypt` modes and Basic256Sha256, Aes128-Sha256-RsaOaep,
    Aes256-Sha256-RsaPss policies (+ deprecated Basic256 / Basic128Rsa15);
  - anonymous and/or username / password authentication (users defined on the server);
    passwords are hashed (scrypt + salt) as soon as they are entered, only the digest is kept;
  - server certificate `OPCUA@Sulfur` (generated on first start);
  - separate server / client certificate stores, with approval of rejected certificates from the
    interface. Location: `<userData>/modules/opcua/pki/{server,client}`
    (Linux: `~/.config/sulfur/…`, Windows: `%APPDATA%\sulfur\…`);
  - on the client side, “Discover endpoints” lists the mode / policy pairs offered by the server.
