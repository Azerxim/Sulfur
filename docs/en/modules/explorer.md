# Network explorer module

[Documentation](../README.md) · [All modules](../README.md#modules) · **English** · [Français](../../fr/modules/explorer.md)

Finds the industrial and IT devices of a test network and identifies them, **only within the
private networks** (RFC 1918): 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16.

## Targets

- **Entry**: addresses (`192.168.1.10`), CIDR networks (`192.168.1.0/24`, without the network and
  broadcast addresses), ranges (`10.0.0.10-50` or `10.0.0.10-10.0.0.50`) and host names, separated
  by commas, spaces or line breaks; 4,096 addresses at most.
- **Checking**: the main process checks every entry, while typing and again when the search starts.
  An entry that leaves the private networks, even partly, is refused as a whole, as is a host name
  that resolves outside them (`localhost` included). The interface only sends the entry, never a
  list of addresses.
- **Networks of the PC**: the private networks of the PC are proposed (limited to their /24). The
  number of addresses covered by the entry, the first and the last one are shown below the entry.

## Subnet calculator

From an IPv4 address and a mask (/0 to /32; entering `192.168.1.10/24` sets both at once): network
in CIDR notation, mask and wildcard mask, broadcast address, host range, numbers of addresses and of
usable hosts, type (private, public, loopback, link-local, CGNAT, multicast…) and historical class,
plus the address, mask, network and broadcast in binary (network bits highlighted). /31
(point-to-point links, RFC 3021) and /32 subnets have no reserved network or broadcast address.

*Use as target* makes the calculated network the search target, if it is private and holds at most
4,096 addresses.

## Services searched

Each service can be turned on and its ports changed (16 at most, comma-separated). Remote access
services are off by default.

| Group         | Service         | Default ports       | Identification                                                                    |
| ------------- | --------------- | ------------------- | --------------------------------------------------------------------------------- |
| Automation    | Modbus TCP      | 502                 | Device identification (function 43 / 14), for each Unit ID tried                  |
|               | Siemens S7      | 102                 | System status lists: order number, name, type, serial number, version, RUN / STOP |
|               | OPC UA          | 4840                | FindServers and GetEndpoints (no session): application, product, security         |
|               | EtherNet/IP     | 44818               | ListIdentity: vendor, type, product code, revision, serial number, name           |
|               | BACnet/IP (UDP) | 47808               | Who-Is / I-Am: device instance, vendor                                            |
|               | IEC 60870-5-104 | 2404                | Test frame (TESTFR)                                                               |
|               | DNP3            | 20000               | Port open                                                                         |
| IT            | MQTT            | 1883, 8883 (TLS)    | CONNECT / CONNACK: anonymous connection accepted or credentials required          |
|               | HTTP / HTTPS    | 80, 443, 8080, 8443 | Home page: status code, server, title, certificate                                |
|               | SNMP (UDP)      | 161                 | “system” group (`sysDescr`, `sysName`…), communities tried in v2c then v1         |
|               | NTP (UDP)       | 123                 | Stratum, reference, version                                                       |
| Remote access | SSH             | 22                  | Banner                                                                            |
|               | Telnet          | 23                  | Banner                                                                            |
|               | FTP             | 21                  | Banner                                                                            |
|               | VNC             | 5900                | Banner                                                                            |
|               | RDP             | 3389                | X.224 negotiation: security offered                                               |

Identification **only sends read requests**: no write, no CPU start or stop, no OPC UA session. UDP
services are detected by the answer to their identification request, so an SNMP agent that refuses
every community is not detected.

Settings: timeout (100 to 10,000 ms), simultaneous connections (1 to 512), Modbus Unit IDs tried,
S7 CPU slots (rack 0), SNMP communities, and DNS names of the devices found.

## Search

1. **Services**: TCP connections and UDP requests to every target, with the chosen number of
   simultaneous connections. A progress bar follows them.
2. **Identification**: each TCP service found is identified as soon as it is found, 16 at a time.
3. **Names**: DNS names (reverse lookup) of the devices found.

*Stop* starts no new probe: those in progress end within the timeout. The search goes on when
another page is opened; its results stay shown until the next search or *Clear*. A running search
prevents importing a configuration.

## Results

- **Table**: address, name, services found (padlock: TLS port) and identification summary. Clicking
  a line shows the details of each service.
- **Filter**: on the address, name, services, ports and identification fields.
- **Export**: CSV (one line per service, `;` separator) or JSON.
- **Open in…**: for Modbus, S7, OPC UA, MQTT, HTTP, SNMP and NTP, creates a client (or an SNMP
  manager) in that module, named after the device and already set up for it: address, port, Unit ID,
  rack and slot, OPC UA endpoint, SNMP version and community. The module must be enabled.

The certificate of the explorer's OPC UA client is created when the first OPC UA server is
identified, in the module's data folder (`pki/opcua`).
