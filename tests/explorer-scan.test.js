import dgram from 'dgram'
import http from 'http'
import net from 'net'
import mqttPacket from 'mqtt-packet'
import { afterEach, describe, expect, it } from 'vitest'
import {
  identifyBacnet,
  identifyEnip,
  identifyHttp,
  identifyIec104,
  identifyModbus,
  identifyMqtt,
  identifyNtp,
  identifyS7,
  isTcpOpen,
  parseIAm,
  parseListIdentity,
  readBanner,
  stripTelnet
} from '@modules/explorer/main/probes'
import { createLimiter, normalizeScan, Scanner } from '@modules/explorer/main/scanner'
import { DEFAULT_SCAN, SERVICES } from '@modules/explorer/shared/constants'
import { buildIdentificationResponse, encodeFrame, FrameReader, parseRequest } from '@modules/modbus/main/protocol'
import { S7Server } from '@modules/s7/main/server'
import { EXAMPLE_SERVER_CONFIG } from '@modules/s7/shared/constants'
import { errorOf, freePort, sleep } from './helpers'

const HOST = '127.0.0.1'
const allowAll = () => true
const OPTIONS = { timeout: 500 }

/** Serveurs ouverts par un test, fermés après lui. */
const cleanups = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

/** Serveur TCP de test : `onData(socket, chunk)` ; retourne son port. */
async function tcpServer(onData, onConnection = () => {}) {
  const server = net.createServer((socket) => {
    socket.on('error', () => {})
    onConnection(socket)
    socket.on('data', (chunk) => onData(socket, chunk))
  })
  await new Promise((resolve) => server.listen(0, HOST, resolve))
  cleanups.push(() => new Promise((resolve) => server.close(resolve)))
  return server.address().port
}

/** Serveur UDP de test : `reply(message)` retourne la réponse (ou null) ; retourne son port. */
async function udpServer(reply) {
  const socket = dgram.createSocket('udp4')
  socket.on('message', (message, remote) => {
    const answer = reply(message)
    if (answer) socket.send(answer, remote.port, remote.address)
  })
  await new Promise((resolve) => socket.bind(0, HOST, resolve))
  cleanups.push(() => new Promise((resolve) => socket.close(resolve)))
  return socket.address().port
}

/** Esclave Modbus TCP qui ne répond qu'au Unit ID `unitId` (identification 43 / 14). */
function modbusDevice(unitId, objects) {
  return tcpServer((socket, chunk) => {
    for (const frame of new FrameReader().push(chunk)) {
      if (frame.unitId !== unitId) continue
      const req = parseRequest(frame.pdu)
      socket.write(encodeFrame(frame.transactionId, frame.unitId, buildIdentificationResponse(req, objects)))
    }
  })
}

const servicesOnly = (enabled) =>
  Object.fromEntries(
    SERVICES.map((s) => [s.id, { enabled: Object.hasOwn(enabled, s.id), ports: String(enabled[s.id] ?? s.ports) }])
  )

describe('Réglages de recherche', () => {
  it('vérifie cibles, ports, délais et listes', async () => {
    const config = await normalizeScan({ ...DEFAULT_SCAN, targets: '192.168.10.0/30' })
    expect(config.addresses).toEqual(['192.168.10.1', '192.168.10.2'])
    expect(config.services.map((s) => s.id)).not.toContain('ssh')
    expect(config.modbusUnitIds).toEqual([1, 255, 0])
    expect(config.s7Slots).toEqual([0, 1, 2])

    expect(await errorOf(normalizeScan({ ...DEFAULT_SCAN, targets: '8.8.8.8' }))).toMatch(/outside the private/)
    expect(await errorOf(normalizeScan({ ...DEFAULT_SCAN, targets: '10.0.0.1', services: servicesOnly({}) }))).toBe(
      'Choose at least one service to search for'
    )
    const ports = (p) => normalizeScan({ ...DEFAULT_SCAN, targets: '10.0.0.1', services: servicesOnly({ modbus: p }) })
    expect(await errorOf(ports('502, 70000'))).toBe('Modbus TCP: invalid value “70000” (1 to 65535)')
    expect((await ports('502 502 5020')).services[0].ports).toEqual([502, 5020])
    expect(await errorOf(normalizeScan({ ...DEFAULT_SCAN, targets: '10.0.0.1', timeout: 50 }))).toMatch(/timeout/)
    expect(await errorOf(normalizeScan({ ...DEFAULT_SCAN, targets: '10.0.0.1', concurrency: 0 }))).toMatch(
      /simultaneous/
    )
    expect(await errorOf(normalizeScan({ ...DEFAULT_SCAN, targets: '10.0.0.1', modbusUnitIds: '1, 256' }))).toMatch(
      /Unit ID/
    )
  })

  it('borne le nombre de tâches simultanées', async () => {
    const limit = createLimiter(3)
    let active = 0
    let max = 0
    await Promise.all(
      Array.from({ length: 12 }, () =>
        limit(async () => {
          max = Math.max(max, ++active)
          await sleep(5)
          active--
        })
      )
    )
    expect(max).toBe(3)
  })
})

describe('Sondes TCP', () => {
  it('distingue un port ouvert d’un port fermé', async () => {
    const open = await tcpServer(() => {})
    const closed = await freePort()
    expect(await isTcpOpen(HOST, open, 500)).toBe(true)
    expect(await isTcpOpen(HOST, closed, 500)).toBe(false)
  })

  it('identifie un équipement Modbus, Unit ID essayés dans l’ordre', async () => {
    const objects = new Map([
      [0, 'Sulfur'],
      [1, 'SLF-01'],
      [2, 'V1.2'],
      [4, 'Simulateur'],
      [5, 'Modèle A']
    ])
    const port = await modbusDevice(255, objects)
    const identity = await identifyModbus(HOST, port, { unitIds: [1, 255], timeout: 300 })
    expect(identity).toEqual({
      unitId: 255,
      vendor: 'Sulfur',
      productCode: 'SLF-01',
      revision: 'V1.2',
      productName: 'Simulateur',
      modelName: 'Modèle A'
    })
  })

  it('signale un équipement Modbus sans identification (exception)', async () => {
    const port = await tcpServer((socket, chunk) => {
      for (const frame of new FrameReader().push(chunk)) {
        socket.write(encodeFrame(frame.transactionId, frame.unitId, Buffer.from([0x80 | 43, 1])))
      }
    })
    const identity = await identifyModbus(HOST, port, { unitIds: [1], timeout: 300 })
    expect(identity).toMatchObject({ unitId: 1, identification: false })
    expect(identity.exception).toMatch(/^Exception 1/)
  })

  it('identifie une CPU S7 (serveur S7 de Sulfur)', async () => {
    const port = await freePort()
    const server = new S7Server()
    await server.start({ ...EXAMPLE_SERVER_CONFIG, host: HOST, port })
    cleanups.push(() => server.stop())
    const identity = await identifyS7(HOST, port, { slots: [1], timeout: 1000 })
    expect(identity).toMatchObject({
      rack: 0,
      slot: 1,
      orderCode: '6ES7 516-3AN02-0AB0',
      moduleName: 'CPU 1516-3 PN/DP',
      cpuState: 'run'
    })
  })

  it('lit l’identité EtherNet/IP (ListIdentity)', async () => {
    const name = Buffer.from('1756-L83E/B', 'latin1')
    const item = Buffer.alloc(34 + name.length)
    item.writeUInt16LE(1, 0)
    item.writeUInt16LE(1, 18) // fabricant
    item.writeUInt16LE(14, 20) // type
    item.writeUInt16LE(166, 22) // code produit
    item[24] = 33
    item[25] = 11
    item.writeUInt32LE(0x00c0ffee, 28)
    item[32] = name.length
    name.copy(item, 33)
    const body = Buffer.alloc(6)
    body.writeUInt16LE(1, 0)
    body.writeUInt16LE(0x0c, 2)
    body.writeUInt16LE(item.length, 4)
    const header = Buffer.alloc(24)
    header.writeUInt16LE(0x63, 0)
    header.writeUInt16LE(body.length + item.length, 2)
    const response = Buffer.concat([header, body, item])

    expect(parseListIdentity(response.subarray(0, 30))).toBeUndefined()
    const port = await tcpServer((socket, chunk) => chunk.readUInt16LE(0) === 0x63 && socket.write(response))
    expect(await identifyEnip(HOST, port, OPTIONS)).toEqual({
      vendorId: 1,
      deviceType: 14,
      productCode: 166,
      revision: '33.11',
      serialNumber: '0x00C0FFEE',
      productName: '1756-L83E/B'
    })
  })

  it('confirme une station IEC 104 (TESTFR)', async () => {
    const port = await tcpServer((socket, chunk) => {
      if (chunk[2] === 0x43) socket.write(Buffer.from([0x68, 0x04, 0x83, 0x00, 0x00, 0x00]))
    })
    expect(await identifyIec104(HOST, port, OPTIONS)).toEqual({ testFrame: true })
  })

  it('interroge un broker MQTT (CONNECT / CONNACK)', async () => {
    const port = await tcpServer((socket) => socket.write(mqttPacket.generate({ cmd: 'connack', returnCode: 5 })))
    expect(await identifyMqtt(HOST, port, OPTIONS)).toEqual({
      protocol: 'MQTT 3.1.1',
      tls: false,
      result: 'notAuthorized'
    })
  })

  it('lit le serveur et le titre d’une page HTTP', async () => {
    const server = http.createServer((req, res) => {
      res.setHeader('Server', 'Sulfur-Test/1.0')
      res.end('<html><head><title>Pupitre &amp; supervision</title></head></html>')
    })
    await new Promise((resolve) => server.listen(0, HOST, resolve))
    cleanups.push(() => new Promise((resolve) => server.close(resolve)))
    // Port déclaré HTTPS : HTTP essayé ensuite.
    const identity = await identifyHttp(HOST, server.address().port, { timeout: 500, secure: true })
    expect(identity).toMatchObject({
      secure: false,
      status: 200,
      server: 'Sulfur-Test/1.0',
      title: 'Pupitre & supervision'
    })
  })

  it('lit une bannière (SSH, Telnet)', async () => {
    const ssh = await tcpServer(
      () => {},
      (socket) => socket.write('SSH-2.0-OpenSSH_9.6\r\n')
    )
    expect(await readBanner(HOST, ssh, OPTIONS)).toEqual({ banner: 'SSH-2.0-OpenSSH_9.6' })
    const mute = await tcpServer(() => {})
    expect(await readBanner(HOST, mute, { timeout: 200 })).toEqual({ banner: null })
    expect(stripTelnet(Buffer.from([0xff, 0xfb, 0x01, 0x4c, 0x6f, 0x67, 0x69, 0x6e, 0x3a])).toString()).toBe('Login:')
  })
})

describe('Sondes UDP', () => {
  it('interroge un serveur NTP', async () => {
    const port = await udpServer((message) => {
      const reply = Buffer.alloc(48)
      reply[0] = (4 << 3) | 4
      reply[1] = 1
      reply.write('GPS', 12, 'latin1')
      return message[0] & 0x03 ? reply : null
    })
    expect(await identifyNtp(HOST, port, OPTIONS)).toMatchObject({ version: 4, stratum: 1, reference: 'GPS' })
  })

  it('reconnaît un équipement BACnet (Who-Is / I-Am)', async () => {
    // I-Am : instance 1234, APDU 1476, segmentation 3, fabricant 260.
    const iAm = Buffer.from([
      0x81, 0x0b, 0x00, 0x14, 0x01, 0x00, 0x10, 0x00, 0xc4, 0x02, 0x00, 0x04, 0xd2, 0x22, 0x05, 0xc4, 0x91, 0x03, 0x22,
      0x01, 0x04
    ])
    expect(parseIAm(iAm)).toEqual({ deviceInstance: 1234, maxApdu: 1476, segmentation: 3, vendorId: 260 })
    const port = await udpServer((message) => (message[10] === 0x10 && message[11] === 0x08 ? iAm : null))
    expect(await identifyBacnet(HOST, port, OPTIONS)).toMatchObject({ deviceInstance: 1234, vendorId: 260 })
  })

  it('rejette un service UDP muet après le délai', async () => {
    const port = await udpServer(() => null)
    expect(await errorOf(identifyNtp(HOST, port, { timeout: 200 }))).toBe('No response in time')
  })
})

describe('Recherche', () => {
  it('trouve et identifie les équipements, puis s’arrête', async () => {
    const modbus = await modbusDevice(
      1,
      new Map([
        [0, 'Sulfur'],
        [1, 'SLF-01'],
        [2, 'V1.0']
      ])
    )
    const ssh = await tcpServer(
      () => {},
      (socket) => socket.write('SSH-2.0-Test\r\n')
    )
    const statuses = []
    const scanner = new Scanner({ allow: allowAll, onStatus: (s) => statuses.push(s) })
    const started = await scanner.start({
      ...DEFAULT_SCAN,
      targets: HOST,
      timeout: 300,
      resolveNames: false,
      services: servicesOnly({ modbus: `${modbus}`, ssh: `${ssh}`, http: `${await freePort()}` })
    })
    expect(started.running).toBe(true)
    expect(scanner.running).toBe(true)
    expect(await errorOf(scanner.start({ ...DEFAULT_SCAN, targets: HOST }))).toBe('A search is already running')

    for (let i = 0; i < 100 && scanner.running; i++) await sleep(20)
    const status = scanner.status()
    expect(status.running).toBe(false)
    expect(status.progress).toMatchObject({ phase: 'done', done: 3, total: 3, stopped: false })
    expect(status.devices).toHaveLength(1)
    const [device] = status.devices
    expect(device.address).toBe(HOST)
    expect(device.services.map((s) => [s.id, s.port])).toEqual(
      [
        ['ssh', ssh],
        ['modbus', modbus]
      ].sort((a, b) => a[1] - b[1])
    )
    expect(device.services.find((s) => s.id === 'modbus').identity).toMatchObject({ unitId: 1, vendor: 'Sulfur' })
    expect(device.services.find((s) => s.id === 'ssh').identity).toEqual({ banner: 'SSH-2.0-Test' })
    expect(statuses.at(-1).running).toBe(false)

    expect(scanner.clear().devices).toEqual([])
  })

  it('n’accepte que les réseaux privés', async () => {
    const scanner = new Scanner()
    expect(await errorOf(scanner.start({ ...DEFAULT_SCAN, targets: HOST }))).toMatch(/outside the private/)
    expect(scanner.running).toBe(false)
  })
})
