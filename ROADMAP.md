# Sulfur roadmap

**English** · [Français](ROADMAP.fr.md)

Planned direction for Sulfur, ordered by priority. Versions group work by theme; there are no fixed
dates. Items further down are less certain and may change.

## Initialization

- [X] Modular Electron + React + TailwindCSS shell: modules with a main part (IPC) and a renderer part
- [X] **OPC UA** module: simulated server (variables editable while running) and client (browse,
  read / write, subscriptions); security modes and policies, users with hashed passwords,
  certificate stores with approval
- [X] **Modbus TCP** module: server (four tables, typed simulated points) and client (decoding, polling);
  Modbus/TCP Security (mutual TLS, role-based authorization), IP allow list, rate limiting,
  read-only mode, security log
- [X] Information page (IP addresses, system; on Windows as administrator, network adapter
  settings: enabled state, DHCP or static addresses, gateway, DNS), Settings page
- [X] English (default) and French, light and dark themes, collapsible sections

## Stabilization

Make what exists reliable before adding features.

- [X] **Save configurations**: today, server and client settings are lost when the app closes. Save them
  per module and restore them on start.
- [X] **Import / export** configurations as JSON files, to share a test setup.
- [X] **Automated tests in the repository**: OPC UA, Modbus and translation tests with Vitest
  (`npm test`).
- [X] **Continuous integration** (GitHub Actions): build, tests and lint on every pull
  request, installers on every version tag.
- [X] **Lint and formatting**: ESLint + Prettier with a shared configuration.
- [X] **Packaging**: application icon, Windows (NSIS), Linux (AppImage, .deb)
  and macOS (DMG) installers produced by the CI.
- [X] **Updates**: new versions detected from the GitHub releases, downloaded and installed from the
  settings (Windows, AppImage, .deb; on macOS, link to the release). Automatic check can be turned off.
- [X] **Multiple servers and clients**: as many instances as needed per module, none by default
  (SDK foundation: `defineInstances`, `InstancesPage`).
  - [X] Foundation (SDK, activity, simulator, trends, configuration migration) and the Modbus module.
  - [X] Other protocol modules: OPC UA, HTTP, NTP, Siemens S7, MQTT, SNMP, Syslog, DNS, DHCP,
    LDAP / RADIUS, TFTP, FTP / SFTP, CoAP / LwM2M.
  - [X] S7CommPlus (formerly the additional module Siemens S7 Enhanced), built into the Siemens S7 module.

## Simulation features

Make the simulators more useful for testing real equipment and software.

- [X] **Fault injection**: response delays, dropped connections, forced exceptions (Modbus) or bad
  status codes (OPC UA), to test how clients behave when things go wrong.
- [X] **Scenarios**: chain value changes over time (scripted or recorded) and replay them (Simulator
  module, like fault injection).
- [X] **Node flows** in the manner of Node-RED: graphical editor, deployed flows running
  continuously (triggers, points, ramps, faults, logic, JavaScript function, generators, debug);
  they replace scenarios, which are converted automatically.
- [X] **Trends and data logging**: charts of monitored values, CSV export (Trends module).
- [X] **OPC UA**: arrays and structured types, methods, events and alarms, history read, address space
  import (NodeSet2 XML).
- [X] **Modbus**: register explorer on the server side, several Unit IDs on one server (gateway
  simulation), device identification (function 43 / 14), read/write multiple registers (function 23).

## Standard and additional modules

Sulfur is distributed under the [Apache License 2.0](LICENSE). The application and the **standard**
modules are built into this repository; **additional** modules, marked *(additional)* in this
roadmap, are distributed as separate packages and installed on demand. An additional module is free
or paid, as its developer chooses; a paid module can be evaluated free of charge in trial mode
before buying a licence. Anyone can build their own module with the module SDK and install it in
Sulfur, without any approval or signature. Unmarked modules are standard.

| Type                                    | Modules                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Standard** (built in)                 | OPC UA, Modbus (TCP, RTU, ASCII), HTTP / REST, NTP, MQTT, SNMP, Syslog, DNS, LDAP / RADIUS, FTP / SFTP, TFTP, TCP / UDP proxy, DHCP, CoAP / LwM2M, Siemens S7, PLCSim Advanced, Certificate authority, Network explorer, Serial terminal, Simulator, Trends |
| **Additional** (separate packages)      | Sparkplug B, EtherNet/IP (CIP), BACnet/IP, OPC UA PubSub, Mitsubishi MC / SLMP, Omron FINS, Beckhoff ADS, KNX/IP, PROFINET DCP, IEC 60870-5-104, DNP3, IEC 61850, DLMS/COSEM, M-Bus, PTP |

Structure to set up before the first additional module:

- [X] **License**: Apache-2.0 for the application and the standard modules, contributors'
  [CLA](CLA.md) signed on the first pull request.
- [X] **Module manifest**: id, version, edition (`standard` / `additional`), required module API
  version and minimum Sulfur version; an incompatible module is refused with a clear message
  (listed in Settings → Modules).
- [X] **Module SDK**: publish the module contract (`ctx.handle` / `emit` / `expose` / `peers`,
  data points, i18n helpers, shared UI components) as a versioned package, so that additional
  modules, including the users' own modules, can be built outside this repository. The module API
  follows semantic versioning.
  `@azerxim/sulfur-sdk` (`packages/sdk`, TypeScript declarations included), used by every built-in
  module and published on GitHub Packages on the `sdk-v*` tags.
- [X] **External modules**: `src/main/modules.js` and `src/renderer/src/modules.js` become a
  registry fed by the built-in modules and by the module packages installed in the user data
  folder. The interface of an external module is loaded dynamically (dedicated protocol) and shares
  React and the UI components through the SDK instead of bundling them again.
  Packages (`module.json` + built files) produced by `buildModule` (`@azerxim/sulfur-sdk/build`),
  served by the `sulfur-module://` protocol, Tailwind styles on the Sulfur theme
  (`@azerxim/sulfur-sdk/module.css`); loading opt-in in Settings → Modules, refresh without
  restarting Sulfur.
- [X] **Module packages**: single-file archive of a module (`module.json` + built files), not
  signed. Installing, updating and removing modules from a *Modules* page in the Settings; since a
  module runs with the rights of the main process, the publisher and the requested version are
  shown and installation is confirmed explicitly.
  `<id>-<version>.sulfur-module` file (ZIP) produced by `packModule` (`@azerxim/sulfur-sdk/build`),
  read with limits (relative paths, 2000 files, 200 MB, CRC); optional `author` field in the
  manifest; Settings → Modules → *External modules*: *Install a package…*, list of the installed
  packages and removal, automatic refresh when the external modules are loaded.
- [X] **Configurations**: on import, the sections of a module that is not installed are kept and
  reported (they are ignored today).
  Kept in `<userData>/modules/<id>/config.json`, applied (with `migrateConfig`) once the module is
  installed and loaded, and included again in the next export.
- [X] **Module development guide**: documentation and a module template (SDK, `buildModule`,
  packaging), so that users can create and share their own modules.
  [Guide](docs/en/module-guide.md) (EN / FR) and template in `examples/module-template` (counter published
  as a data point), built and run by the tests.
- [X] **Module extensions**: an additional module adds a tab to the page of a standard module
  (module API 1.2, see the [SDK roadmap](packages/sdk/ROADMAP.md)). The module host collects the
  tabs declared by the loaded modules and provides them to their target; the extensible modules
  show them after their own tabs (Siemens S7 first, then OPC UA). The tabs follow the enabling,
  disabling and refreshing of the module that brings them; Settings → Modules shows which module
  a package extends.
- [ ] **Licences and trial mode** of the paid additional modules (module API 1.3, see the
  [SDK roadmap](packages/sdk/ROADMAP.md)); free modules are not concerned.
  - **Trial mode**: from its first activation, a paid module works fully for a period set by its
    publisher in the manifest (30 days by default). At the end of the trial, the module stays
    installed and its configurations are kept; it chooses what remains available (for example
    view only, without starting any server or client) until a licence is imported. A single trial
    period per module and major version.
  - **Offline licence**: file signed (Ed25519) by the module publisher (customer, module, number of
    workstations, end of maintenance date), checked offline with the public key of the manifest; a
    licence covers the versions published before the end of its maintenance.
  - **Settings → Modules**: status of each module (free, trial with the days left, licensed,
    licence expired), import and removal of the licence file, publisher's purchase link.
  - No connection or account required; the trial and the licence rely on the user's good faith,
    with no copy protection.

## New modules: tools

Cross-cutting tools that serve every module and make it easier to set up a test bench.

- [X] **Certificate authority**: root and intermediate authorities (ECDSA, RSA), import of an
  existing authority (certificate and key, certificate only as read-only, current or older PKCS#12
  file), import of an already signed certificate (filed under its issuing authority, with or
  without its key), issuance by profile (TLS server / client, OPC UA application, Modbus/TCP
  Security with role), CSR signing, revocation and CRL, PEM / DER / chain / PKCS#12 export, without
  going through OpenSSL; ACME: client (external signers such as Let's Encrypt or step-ca, HTTP-01 /
  DNS-01 challenges, renewal, revocation) and server (Certbot and compatible devices get their
  certificates from Sulfur authorities)
  - [ ] direct installation of the issued certificates in the stores of the Sulfur modules
- [X] **Network explorer**: targets restricted to the private networks (10.0.0.0/8,
  172.16.0.0/12, 192.168.0.0/16): addresses, CIDR networks, ranges and host names are checked, the
  private networks of the PC are proposed. Search for 16 automation, IT and remote access services
  (TCP and UDP, adjustable ports, simultaneous connections, progress, stop), then read-only
  identification: Modbus 43 / 14, S7 system status lists, OPC UA FindServers / GetEndpoints,
  EtherNet/IP ListIdentity, BACnet Who-Is, SNMP `system` group, MQTT, HTTP, NTP, banners, RDP; DNS
  names, filter, CSV / JSON export and *Open in…* (client already set up in the matching module).
- [X] **Serial terminal**: RS-232 / RS-485 links (all line settings, DTR / RTS / CTS / DSR / DCD
  control lines, BREAK), text or hexadecimal sending (periodic if needed), hexadecimal log with frame
  splitting and export, raw serial ↔ TCP gateway (TCP server), data points for the simulator
  - [ ] RFC 2217 gateway (line settings changed by the TCP client) and TCP client mode

## New modules: IT and supervision

Simpler protocols, quick to deliver, useful to supervise and integrate equipment.

- [X] **MQTT**: broker and client, TLS, topic simulation
- [ ] **Sparkplug B** *(additional)*: on top of the MQTT module
- [X] **SNMP**: agent and manager, v1 / v2c / v3 (USM authentication and encryption), simulated MIB
  and traps
- [X] **Syslog**: server and sender, UDP / TCP / TLS
- [X] **HTTP / REST**: simulated server and client (JSON, webhooks, HTTPS, authentication)
- [X] **NTP**: simulated time server, including a deliberately shifted clock to test timestamping and
  certificate validity on equipment
- [X] **TCP / UDP proxy**: relay placed between a real client and a real device (several forwards,
  local port → remote host:port), hexadecimal log of the exchanges with export, and fault injection
  on the traffic (latency, packet loss, disconnections, frame corruption) to test devices without
  modifying them
- [X] **DNS**: authoritative server (local zone, wildcards, automatic PTR, forwarding to upstream
  servers, UDP and TCP) and client
- [X] **DHCP**: test server for an isolated network, restricted to the private networks
  (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16): explicitly chosen interface with a private subnet,
  pool checked against that subnet, warning confirmed before every start, optional MAC allow list,
  log file of every offer and assignment; test client (DISCOVER, lease, RELEASE)
  - [ ] fixed reservations (MAC address → IP address)
  - [ ] requests forwarded by a DHCP relay (giaddr), for test networks behind a router
- [X] **TFTP / FTP / SFTP**: file server for firmware updates and configuration backups of network
  devices and PLCs
  - [X] **SFTP**: server (confined folder, password and public keys, read-only users, Ed25519 host
    key) and client (browsing, transfers, pinned fingerprint)
  - [X] **TFTP**: server (blksize, tsize and timeout options, octet and netascii modes, uploads
    allowed or not) and client (GET / PUT, progress, retransmissions)
  - [X] **FTP / FTPS** (same module as SFTP): server (explicit and implicit FTPS, passive and active modes, resume,
    read-only anonymous login) and client (browsing, transfers, command dialog)
- [X] **RADIUS / LDAP**: simulated authentication server, to test centralized login on switches,
  firewalls and HMIs
  - [X] **LDAP / LDAPS**: read-only LDIF directory (bind, search, StartTLS, LDAPS, memberOf) and
    client
  - [X] **RADIUS** (same module as LDAP): server (NAS clients with shared secret, PAP and CHAP for
    local and LDAP directory accounts, reply attributes including Cisco-AVPair, Message-Authenticator,
    accounting, Status-Server) and client (Access-Request, Status-Server, accounting)
    - [ ] EAP (PEAP / EAP-TLS, 802.1X), MS-CHAPv2, reply attributes by LDAP group, RadSec (RADIUS over TLS)
- [X] **CoAP / LwM2M**: server and client for constrained IoT sensors, alongside MQTT: simulated
  CoAP server (observe, discovery) and client, LwM2M server (registration, read, write, execute,
  observe; TLV, SenML JSON) and simulated LwM2M device
  - [ ] CoAP over DTLS (`coaps`), block-wise transfers (RFC 7959), LwM2M bootstrap

## New modules: industrial automation

- [X] **Modbus RTU / ASCII**: transports added to the Modbus module: RTU and ASCII over serial links
  (slave and master, Unit IDs 1 to 247, broadcast writes) and RTU over TCP
- [X] **Siemens S7** (S7comm): simulated PLC (I / Q / M / DB memory, simulated points,
  identification, RUN / STOP) and client (rack / slot or TSAP, typed reads / writes, monitoring)
- [X] **Siemens PLCSim Advanced**: drive virtual S7-1500 PLCs (create and start instances, read /
  write tags, points published for the simulator and trends). Windows only: PLCSim Advanced must be
  installed and the user gives the path to its DLLs (Simulation Runtime API) in the module settings.
  - [X] Several Runtime Managers at once: this PC and any number of remote PCs, each with its own
    connection at startup; instances named "PC/name"
  - [X] Tag table shared by the tabs, tree of blocks, structures and arrays (arrays of structures
    expanded)
  - [X] Bulk tab: bulk changes to the tags selected by a regular expression (write with captured
    groups, invert, increment), filterable preview, confirmation and undo of the last operation,
    presets, CSV import / export, help writing expressions (cheat sheet, wildcards, picking in the
    tree), optional write to every powered-on instance of every connected PC
  - [ ] Forcing: value written again on every read cycle so it stays fixed whatever the program does
  - [ ] Access to data blocks by address (`DB1.DBW0`), in addition to the I, Q and M areas
  - [ ] Synchronized / single-step mode: simulation time speed, pause, cycle by cycle
  - [ ] Reads driven by the PLC's end-of-cycle events, faster and more consistent than periodic
    reads
  - [ ] Grouped monitoring, exported as CSV or as a TIA Portal watch table
  - [ ] Save and restore an instance's state (memory, values) to return to a test starting point
  - [ ] Automatic startup of a list of instances (power on, RUN, predefined IP addresses) when
    Sulfur starts
  - [ ] Actions on several instances at once (all to RUN or STOP)
  - [ ] License status and CPU diagnostic buffer in the Instances card
  - [ ] Automatic reconnection of the PowerShell bridge after an unexpected stop (increasing delay
    between attempts)
  - [ ] Reads split into batches for tables of several thousand tags
- [X] **Siemens S7: S7CommPlus** (formerly the additional module Siemens S7 Enhanced, built into
  the Siemens S7 module in Sulfur 0.8): protocol of the S7-1500 (firmware V2.9 and later) and
  S7-1200 (V4.5 and later) over TLS 1.3. One simulated CPU, two protocols: S7comm and S7CommPlus on
  the same port, on the same blocks and values (symbolic access to points, optimized blocks kept for
  S7CommPlus, protection levels and password, shared RUN / STOP and faults). S7 client with a
  protocol choice: symbolic access without PUT / GET, browsing of blocks, structures and arrays,
  authentication, pinnable certificate, monitoring published as points. Types shared by both
  protocols (LInt, ULInt, LWord, WChar, WString, Time, LTime, Date, Time_Of_Day) and arrays; import
  of the Siemens S7 Enhanced settings
  - [ ] tests with a real CPU and PLCSim Advanced
  - [ ] subscriptions instead of periodic polling, alarms
  - [ ] DTL, Date_And_Time, LDT, LTOD, S5Time types, multi-dimension arrays, arrays of structures
    in the simulated PLC
- [ ] **EtherNet/IP (CIP)** *(additional)*: Rockwell / Allen-Bradley controllers
- [ ] **BACnet/IP** *(additional)*: building automation (HVAC, lighting)
- [ ] **OPC UA PubSub** *(additional)*: publish / subscribe mode of OPC UA, as an extension of the OPC UA module
- [ ] **Mitsubishi MC / SLMP** and **Omron FINS** *(additional)*: Mitsubishi MELSEC and Omron PLCs
- [ ] **Beckhoff ADS** *(additional)*: TwinCAT PLCs, symbolic access to variables
- [ ] **KNX/IP** *(additional)*: building automation, alongside BACnet/IP
- [ ] **PROFINET DCP** *(additional)*: device discovery, naming and addressing (without the cyclic
  real-time exchange, which requires a dedicated driver)

## New modules: energy, metering and transport

- [ ] **IEC 60870-5-104** and **DNP3** *(additional)*: telecontrol
- [ ] **IEC 61850** (MMS, GOOSE) *(additional)*: electrical substations; requires a native library (libiec61850)
- [ ] **DLMS/COSEM** (IEC 62056) and **M-Bus** *(additional)*: energy and water meter reading
- [ ] **PTP** (IEEE 1588) *(additional)*: precise time synchronization, alongside NTP (used in
  IEC 61850 substations); limited accuracy without hardware timestamping

Each new module follows the existing module contract (main / renderer / shared, its own translations);
additional modules use the module SDK and are distributed as separate packages.
The order within each version will be set according to needs.

## Later

- **Links between modules**: map a variable from one module to another (e.g. an OPC UA variable
  mirrored to a Modbus register) to simulate a gateway or a complete installation.
  Already possible with a simulator flow (*Point change* → *Write a point*); a direct link, without
  a flow, remains to be offered.
- **Security hardening**:
  - enable the renderer sandbox;
  - encrypt the saved configurations that contain secrets;
  - validate certificates against a certificate authority, with revocation lists, in addition to
    pinning;
  - OPC UA X.509 user tokens.
- **Interface**: several windows, keyboard shortcuts, accessibility review, more languages.
- **Module marketplace**: community modules, free or paid, published on the
  [Sulfur website](https://sulfur.topazdev.fr) (catalogue, publishing with review, sales and
  payouts to the publishers). In the application:
  - catalogue in Settings → Modules: search, module page, one-click installation and updates,
    instead of downloading the package by hand;
  - verification of the signature of the marketplace packages and of the publisher, shown before
    installation; packages installed by hand remain possible, unsigned, as today;
  - purchase of a paid module from its page, licence then added automatically (see *Licences and
    trial mode*);
  - works offline: the catalogue is optional and can be disabled, no data is sent apart from
    browsing the catalogue.

## Known limitations

- Number fields use the operating system's decimal separator, whatever the interface language.
- The interface bundle is large (≈ 2.1 MB); it has not been optimized yet.
- The MQTT broker does not support shared subscriptions (`$share/…`) nor MQTT 5.0 enhanced
  authentication (AUTH packet).
- DHCP: Node.js cannot bind a socket to an interface (`SO_BINDTODEVICE`). On Linux and macOS, the
  requests broadcast on the other interfaces reach the server and its log; its replies only leave
  through the chosen interface. The MAC filter limits this on a PC connected to several networks.
  Ports 67 / 68 require administrator rights (or the `CAP_NET_BIND_SERVICE` capability) on Linux.
  Not tested on macOS.
