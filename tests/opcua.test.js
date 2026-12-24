import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SimulationServer } from '@modules/opcua/main/server'
import { SimulationClient } from '@modules/opcua/main/client'
import { PkiStore } from '@modules/opcua/main/pki'
import { describeNodeset } from '@modules/opcua/main/nodesets'
import { EXAMPLE_SERVER_CONFIG, EXAMPLE_SERVER_SECURITY } from '@modules/opcua/shared/constants'
import { t } from '@modules/opcua/shared/i18n'
import { liftRootFolder } from '@modules/opcua/shared/folders'
import { changedFields, flattenValue } from '@modules/opcua/shared/flatten'
import { migrateOpcuaConfig as migrateConfig } from '@modules/opcua/main/migrate'
import { errorOf, freePort, sleep, tempDir } from './helpers'

let tmp, serverPki, clientPki, server, client, url
let events = []

const nodeId = (name) => `ns=1;s=Simulation.${name}`

async function start(security = {}, config = {}) {
  const status = await server.start({
    ...EXAMPLE_SERVER_CONFIG,
    port: await freePort(),
    security: { ...EXAMPLE_SERVER_SECURITY, ...security },
    ...config
  })
  url = status.endpointUrl
  return status
}

/** Connexion + lecture + déconnexion : 'OK' ou le message d'erreur. */
const tryConnect = (security) =>
  errorOf(async () => {
    await client.connect(url, security)
    await client.read(nodeId('Label'))
    await client.disconnect()
  })

/** Début d'un message traduit dont la fin contient le détail technique. */
const prefix = (key) => t(key, { details: '' }).trim()

beforeAll(async () => {
  tmp = await tempDir('opcua')
  serverPki = new PkiStore(`${tmp.dir}/server`)
  clientPki = new PkiStore(`${tmp.dir}/client`)
  server = new SimulationServer(
    serverPki,
    () => {},
    () => {}
  )
  client = new SimulationClient(
    clientPki,
    () => {},
    () => {},
    (event) => events.push(event)
  )
})

afterEach(async () => {
  events = []
  await client.disconnect().catch(() => {})
  await server.stop()
})

afterAll(() => tmp.cleanup())

describe('Serveur OPC UA : certificat et mots de passe', () => {
  it('génère le certificat OPCUA@Sulfur et le conserve entre deux démarrages', async () => {
    await start()
    const own = (await serverPki.list()).own
    expect(own).toHaveLength(1)
    expect(own[0].commonName).toBe('OPCUA@Sulfur')
    await server.stop()
    await start()
    expect((await serverPki.list()).own[0].thumbprint).toBe(own[0].thumbprint)
  })

  it("ne conserve que l'empreinte scrypt des mots de passe", async () => {
    await start({ users: [{ username: 'bob', password: 'secret' }] })
    const status = JSON.stringify(server.status())
    expect(server.status().config.security.users[0].passwordHash).toMatch(/^scrypt\$/)
    expect(status).not.toContain('secret')
    expect(status).not.toContain('"password"')
  })

  it('refuse un utilisateur sans mot de passe et une configuration sans mode', async () => {
    expect(await errorOf(start({ users: [{ username: 'x', passwordHash: null }] }))).toBe(
      t('opcua.errors.userNoPassword', { name: 'x' })
    )
    expect(await errorOf(start({ modes: [] }))).toBe(t('opcua.errors.noMode'))
  })
})

describe('Sécurité OPC UA', () => {
  it('découvre les endpoints proposés', async () => {
    await start()
    const endpoints = await client.discover(url)
    expect(endpoints.some((e) => e.mode === 'None')).toBe(true)
    expect(endpoints.some((e) => e.mode === 'SignAndEncrypt' && e.policy === 'Aes256_Sha256_RsaPss')).toBe(true)
  })

  it.each([
    ['None', { mode: 'None' }],
    ['Sign / Basic256Sha256', { mode: 'Sign', policy: 'Basic256Sha256' }],
    ['SignAndEncrypt / Aes256_Sha256_RsaPss', { mode: 'SignAndEncrypt', policy: 'Aes256_Sha256_RsaPss' }]
  ])('se connecte en %s', async (_, security) => {
    await start()
    expect(await tryConnect(security)).toBe('OK')
  })

  it('authentifie par identifiant / mot de passe', async () => {
    await start({ users: [{ username: 'bob', password: 'secret' }] })
    const user = { auth: 'username', username: 'bob' }
    expect(await tryConnect({ mode: 'SignAndEncrypt', policy: 'Basic256Sha256', ...user, password: 'secret' })).toBe(
      'OK'
    )
    expect(await tryConnect({ mode: 'None', ...user, password: 'secret' })).toBe('OK')
    const wrong = await tryConnect({ mode: 'None', ...user, password: 'Secret' })
    expect(wrong.startsWith(prefix('opcua.errors.authRefused'))).toBe(true)
  })

  it('applique les restrictions : accès anonyme interdit, mode None absent', async () => {
    await start({ allowAnonymous: false, modes: ['SignAndEncrypt'] })
    expect(await tryConnect({ mode: 'SignAndEncrypt', policy: 'Basic256Sha256' })).toBe(t('opcua.errors.noAnonymous'))
    expect(await tryConnect({ mode: 'None' })).toBe(t('opcua.errors.noEndpoint'))
    const admin = { auth: 'username', username: 'admin', password: 'admin' }
    expect(await tryConnect({ mode: 'SignAndEncrypt', policy: 'Basic256Sha256', ...admin })).toBe('OK')
  })

  it("refuse un certificat client inconnu puis l'accepte après approbation", async () => {
    for (const cert of (await serverPki.list()).trusted) await serverPki.remove(cert.thumbprint)
    await start({ autoAcceptCertificates: false })
    const refused = await tryConnect({ mode: 'Sign', policy: 'Basic256Sha256' })
    expect(refused.startsWith(prefix('opcua.errors.certRefused'))).toBe(true)
    const rejected = (await serverPki.list()).rejected
    expect(rejected).toHaveLength(1)
    await serverPki.trust(rejected[0].thumbprint)
    await sleep(1500) // le gestionnaire de certificats relit le dossier
    expect(await tryConnect({ mode: 'Sign', policy: 'Basic256Sha256' })).toBe('OK')
    expect(await tryConnect({ mode: 'None' })).toBe('OK')
  })
})

describe('Modification à chaud des variables', () => {
  it('applique valeurs, droits, simulation, ajout, renommage et suppression', async () => {
    const status = await start()
    await client.connect(url)
    const label = status.config.variables.find((v) => v.name === 'Label')
    const temperature = status.config.variables.find((v) => v.name === 'Temperature')

    server.setValue(label.id, 'direct')
    expect((await client.read(nodeId('Label'))).value).toBe('direct')

    server.upsertVariable({ ...label, writable: false })
    expect((await client.read(nodeId('Label'))).writable).toBe(false)
    expect(await errorOf(client.write(nodeId('Label'), 'x'))).not.toBe('OK')

    server.upsertVariable({ ...temperature, simulation: 'none' })
    const frozen = (await client.read(nodeId('Temperature'))).value
    await sleep(400)
    expect((await client.read(nodeId('Temperature'))).value).toBe(frozen)

    const added = {
      id: 'new',
      name: 'Flow',
      folder: 'Simulation',
      dataType: 'Int32',
      initialValue: 7,
      simulation: 'none',
      period: 1000,
      min: 0,
      max: 1,
      writable: true
    }
    server.upsertVariable(added)
    expect((await client.read(nodeId('Flow'))).value).toBe(7)

    server.upsertVariable({ ...added, name: 'Flow2', dataType: 'Double', initialValue: 1.5 })
    const folder = (await client.browse('i=85')).find((o) => o.displayName === 'Simulation')
    const names = (await client.browse(folder.nodeId)).map((v) => v.displayName)
    expect(names).toContain('Flow2')
    expect(names).not.toContain('Flow')
    expect((await client.read(nodeId('Flow2'))).dataType).toBe('Double')

    expect(await errorOf(() => server.upsertVariable({ ...label, id: 'x', name: 'Counter' }))).toBe(
      t('opcua.errors.exists', { name: 'Simulation/Counter' })
    )

    server.removeVariable('new')
    expect((await client.read(nodeId('Flow2'))).statusCode).not.toBe('Good')

    server.setUpdateRate(50)
    expect(server.status().config.updateRate).toBe(50)
    expect(server.status().config.variables).toHaveLength(EXAMPLE_SERVER_CONFIG.variables.length)
  })
})

/** Variable du dossier Simulation (comme celles de l'exemple), sauf `folder` donné. */
const variable = (name, extra = {}) => ({
  id: name,
  name,
  folder: 'Simulation',
  dataType: 'Double',
  initialValue: 0,
  simulation: 'none',
  period: 1000,
  min: 0,
  max: 1,
  writable: true,
  ...extra
})

/** Attend qu'une condition soit remplie (événements reçus de façon asynchrone). */
async function waitFor(check, timeout = 5000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = check()
    if (result) return result
    await sleep(50)
  }
  throw new Error('délai dépassé')
}

describe('Tableaux et types structurés', () => {
  it('expose, lit et écrit des tableaux et des structures', async () => {
    await start(
      {},
      {
        structures: [
          {
            id: 's1',
            name: 'Point',
            fields: [
              { name: 'X', dataType: 'Double', array: false },
              { name: 'Label', dataType: 'String', array: false },
              { name: 'Tags', dataType: 'String', array: true }
            ]
          }
        ],
        variables: [
          variable('Position', { dataType: 'Point', initialValue: '{"X": 1.5, "Label": "a"}' }),
          variable('Table', { dataType: 'Int32', arrayLength: 3, initialValue: '1, 2' }),
          variable('Wave', { arrayLength: 4, simulation: 'sine', period: 1000, min: 0, max: 10 })
        ],
        methods: [],
        alarms: []
      }
    )
    await client.connect(url)

    const position = await client.read(nodeId('Position'))
    expect(position.dataType).toBe('Point')
    expect(position.value).toEqual({ x: 1.5, label: 'a', tags: [] })
    await client.write(nodeId('Position'), '{"x": 3, "label": "b", "tags": ["u", "v"]}')
    expect(server.values().Position).toEqual({ x: 3, label: 'b', tags: ['u', 'v'] })
    server.setValue('Position', { X: 4 })
    expect((await client.read(nodeId('Position'))).value).toEqual({ x: 4, label: '', tags: [] })

    const table = await client.read(nodeId('Table'))
    expect(table.dataType).toBe('Int32[]')
    expect(table.value).toEqual([1, 2, 0])
    await client.write(nodeId('Table'), '7; 8; 9')
    expect(server.values().Table).toEqual([7, 8, 9])
    expect(await errorOf(client.write(nodeId('Table'), '1.5, 2'))).toBe(t('errors.invalidInteger', { value: '1.5' }))

    expect((await client.read(nodeId('Wave'))).value).toHaveLength(4)
    // Éléments déphasés, dès le premier pas de simulation (tous à la valeur initiale avant lui).
    await expect
      .poll(async () => new Set((await client.read(nodeId('Wave'))).value).size, { timeout: 2000 })
      .toBeGreaterThan(1)
  })

  it('gère les structures imbriquées et les tableaux de structures', async () => {
    const structures = [
      {
        id: 'p',
        name: 'Point',
        fields: [
          { name: 'X', dataType: 'Double', array: false },
          { name: 'Y', dataType: 'Double', array: false }
        ]
      },
      {
        id: 'm',
        name: 'Motor',
        fields: [
          { name: 'Running', dataType: 'Boolean', array: false },
          { name: 'Position', dataType: 'Point', array: false },
          { name: 'Path', dataType: 'Point', array: true }
        ]
      }
    ]
    await start(
      {},
      {
        structures,
        variables: [
          variable('Motor', {
            dataType: 'Motor',
            initialValue: '{"Running": true, "Position": {"X": 1, "Y": 2}, "Path": [{"X": 3}]}'
          }),
          variable('Points', { dataType: 'Point', arrayLength: 2, initialValue: '[{"X": 5}]' })
        ],
        methods: [
          {
            id: 'move',
            name: 'Move',
            folder: 'Simulation',
            inputs: [
              { name: 'Target', dataType: 'Point', array: false },
              { name: 'Steps', dataType: 'Point', array: true }
            ],
            outputs: [
              { name: 'Target', dataType: 'Point', array: false },
              { name: 'Steps', dataType: 'Point', array: true }
            ],
            behavior: 'echo'
          }
        ],
        alarms: []
      }
    )
    await client.connect(url)

    const motor = await client.read(nodeId('Motor'))
    expect(motor.dataType).toBe('Motor')
    expect(motor.value).toEqual({ running: true, position: { x: 1, y: 2 }, path: [{ x: 3, y: 0 }] })
    await client.write(
      nodeId('Motor'),
      JSON.stringify({
        running: false,
        position: { x: 7, y: 8 },
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 2 }
        ]
      })
    )
    expect(server.values().Motor).toEqual({
      running: false,
      position: { x: 7, y: 8 },
      path: [
        { x: 1, y: 1 },
        { x: 2, y: 2 }
      ]
    })

    const points = await client.read(nodeId('Points'))
    expect(points.dataType).toBe('Point[]')
    expect(points.value).toEqual([
      { x: 5, y: 0 },
      { x: 0, y: 0 }
    ])
    await client.write(nodeId('Points'), '[{"x": 1, "y": 2}, {"x": 3, "y": 4}]')
    expect(server.values().Points).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 }
    ])

    const move = await client.call(nodeId('Move'), ['{"x": 1, "y": 2}', '[{"x": 3, "y": 4}]'])
    expect(move.statusCode).toBe('Good')
    expect(move.outputs.map((o) => o.value)).toEqual([{ x: 1, y: 2 }, [{ x: 3, y: 4 }]])
  })

  it('simule les champs d’une structure', async () => {
    const structures = [
      {
        id: 'p',
        name: 'Point',
        fields: [
          { name: 'X', dataType: 'Double', array: false },
          { name: 'Y', dataType: 'Double', array: false },
          { name: 'Label', dataType: 'String', array: false }
        ]
      },
      {
        id: 'm',
        name: 'Motor',
        fields: [
          { name: 'Position', dataType: 'Point', array: false },
          { name: 'Speed', dataType: 'Int32', array: false }
        ]
      }
    ]
    await start(
      {},
      {
        structures,
        variables: [
          variable('Motor', {
            dataType: 'Motor',
            initialValue: '{"Position": {"Label": "m1"}}',
            simulation: 'sine',
            period: 1000,
            min: 0,
            max: 100
          })
        ],
        methods: [],
        alarms: []
      }
    )
    await sleep(400)
    const { position, speed } = server.values().Motor
    expect(position.label).toBe('m1')
    expect(Number.isInteger(speed)).toBe(true)
    // Champs déphasés : valeurs différentes au même instant.
    expect(new Set([position.x, position.y, speed]).size).toBeGreaterThan(1)
  })

  it('refuse un type structuré invalide', async () => {
    const structures = [{ id: 's', name: 'Bad Name', fields: [{ name: 'X', dataType: 'Double' }] }]
    expect(await errorOf(start({}, { structures }))).toBe(t('opcua.errors.invalidName', { name: 'Bad Name' }))
  })

  it('simule une variable String avec un générateur numérique', async () => {
    await start({}, { variables: [variable('Text', { dataType: 'String', simulation: 'ramp', max: 100 })], alarms: [] })
    await sleep(300)
    expect(server.values().Text).toMatch(/^\d+(\.\d+)?$/)
  })
})

describe('Valeurs transmises (simulateur, interface)', () => {
  it("lit les seules variables demandées et n'envoie les valeurs qu'après une modification", async () => {
    const sent = []
    server.onValues = (values) => sent.push(values)
    try {
      await start({}, { variables: [variable('A'), variable('B', { initialValue: 2 })], alarms: [] })
      expect(server.read(['B', 'Inconnue'])).toEqual({ B: 2, Inconnue: undefined })
      await sleep(600)
      sent.length = 0
      await sleep(600)
      expect(sent).toEqual([]) // rien n'a changé : aucun envoi
      for (let i = 1; i <= 50; i++) server.setValue('A', i)
      await sleep(400)
      expect(sent).toEqual([{ A: 50, B: 2 }]) // 50 écritures : un seul envoi groupé
    } finally {
      server.onValues = () => {}
    }
  })
})

describe('Changements des variables surveillées', () => {
  it('met à plat les champs d’une structure et repère ceux qui changent', () => {
    const motor = { running: true, position: { x: 1, y: 2 }, path: [{ x: 3 }], tags: ['a'] }
    expect(flattenValue(motor)).toEqual([
      { path: '.running', value: true },
      { path: '.position.x', value: 1 },
      { path: '.position.y', value: 2 },
      { path: '.path[0].x', value: 3 },
      { path: '.tags', value: ['a'] }
    ])
    expect(flattenValue(5)).toEqual([{ path: '', value: 5 }])
    const next = { ...motor, position: { x: 1, y: 7 }, path: [{ x: 3 }, { x: 4 }] }
    expect(changedFields(motor, next)).toEqual([
      { path: '.position.y', old: 2, new: 7 },
      { path: '.path[1].x', old: undefined, new: 4 }
    ])
    expect(changedFields(1, 1)).toEqual([])
    expect(changedFields(1, 2)).toEqual([{ path: '', old: 1, new: 2 }])
  })

  it('enregistre la valeur initiale puis chaque champ modifié', async () => {
    const structures = [
      {
        id: 'p',
        name: 'Point',
        fields: [
          { name: 'X', dataType: 'Double', array: false },
          { name: 'Y', dataType: 'Double', array: false }
        ]
      }
    ]
    await start(
      {},
      {
        structures,
        variables: [variable('Position', { dataType: 'Point', initialValue: '{"X": 1, "Y": 2}' }), variable('Speed')],
        methods: [],
        alarms: []
      }
    )
    await client.connect(url)
    client.clearChanges()
    await client.subscribe(nodeId('Position'), 'Simulation/Position')
    await client.subscribe(nodeId('Speed'), 'Simulation/Speed')
    await sleep(1000)
    server.setValue('Position', { X: 1, Y: 5 })
    server.setValue('Speed', 3)
    await sleep(1000)
    const changes = client.changeLog().map((c) => [c.label, c.kind, c.field, c.old, c.new])
    expect(changes).toEqual([
      ['Simulation/Position', 'initial', '', null, { x: 1, y: 2 }],
      ['Simulation/Speed', 'initial', '', null, 0],
      ['Simulation/Position', 'value', '.y', 2, 5],
      ['Simulation/Speed', 'value', '', 0, 3]
    ])
    expect(client.clearChanges()).toEqual([])
    expect(client.changeLog()).toEqual([])
  })
})

describe('Navigation', () => {
  it('suit les points de continuation d’un serveur qui découpe ses réponses (S7-1500)', async () => {
    await start()
    await client.connect(url)
    const all = (await client.browse('ns=1;s=Simulation')).map((n) => n.displayName)
    expect(all.length).toBeGreaterThan(3)
    // Une seule référence par réponse : les suivantes sont obtenues par BrowseNext.
    client.session.requestedMaxReferencesPerNode = 1
    expect((await client.browse('ns=1;s=Simulation')).map((n) => n.displayName)).toEqual(all)
    const { variables } = await client.folderVariables('ns=1;s=Simulation', 'Simulation', 100)
    expect(variables.length).toBe(6)
  })
})

describe('Sous-dossiers', () => {
  /** NodeId d'un élément ou d'un dossier placé sous Objects. */
  const at = (path) => `ns=1;s=${path}`
  const names = async (id) => (await client.browse(id)).map((n) => n.displayName)

  it('range variables, méthodes et alarmes dans des sous-dossiers créés et retirés à la demande', async () => {
    await start(
      {},
      {
        variables: [
          variable('Speed', { folder: 'Line1/Motor', initialValue: 1 }),
          variable('Speed2', { name: 'Speed', folder: ' Line2 / Motor ', initialValue: 2 }),
          variable('Level', { folder: 'Line1' })
        ],
        methods: [],
        alarms: [{ id: 'a1', name: 'High', folder: 'Line1/Motor', variable: 'Speed', high: 80 }]
      }
    )
    await client.connect(url)
    // Même nom dans deux dossiers ; dossier normalisé.
    expect((await client.read(at('Line1.Motor.Speed'))).value).toBe(1)
    expect((await client.read(at('Line2.Motor.Speed'))).value).toBe(2)
    expect(server.status().config.variables.find((v) => v.id === 'Speed2').folder).toBe('Line2/Motor')
    expect(await names(at('Line1'))).toEqual(expect.arrayContaining(['Motor', 'Level']))
    expect(await names(at('Line1.Motor'))).toEqual(expect.arrayContaining(['Speed', 'High']))

    // Méthode dans un dossier : la variable du même nom est prise dans son dossier.
    server.upsertMethod({
      id: 'm1',
      name: 'SetSpeed',
      folder: 'Line2/Motor',
      inputs: [{ name: 'Speed', dataType: 'Double', array: false }],
      outputs: [],
      behavior: 'variables'
    })
    await client.call(at('Line2.Motor.SetSpeed'), ['9'])
    expect((await client.read(at('Line2.Motor.Speed'))).value).toBe(9)
    expect((await client.read(at('Line1.Motor.Speed'))).value).toBe(1)

    // Variable déplacée : le dossier vidé disparaît.
    server.removeMethod('m1')
    server.upsertVariable(variable('Speed2', { name: 'Speed', folder: 'Line3', initialValue: 2 }))
    expect((await client.read(at('Line3.Speed'))).value).toBe(2)
    expect(await names('i=85')).toEqual(expect.arrayContaining(['Line1', 'Line3']))
    expect(await names('i=85')).not.toContain('Line2')

    // Conflits : même nom dans un dossier, nom d'un sous-dossier voisin.
    expect(await errorOf(() => server.upsertVariable(variable('x', { name: 'Level', folder: 'Line1' })))).toBe(
      t('opcua.errors.exists', { name: 'Line1/Level' })
    )
    expect(await errorOf(() => server.upsertVariable(variable('y', { name: 'Motor', folder: 'Line1' })))).toBe(
      t('opcua.errors.exists', { name: 'Line1/Motor' })
    )
  })

  it('surveille les variables d’un dossier et de ses sous-dossiers', async () => {
    await start(
      {},
      {
        variables: [
          variable('A', { folder: 'Line1' }),
          variable('B', { folder: 'Line1/Motor' }),
          variable('C', { folder: 'Line1/Motor/Deep' }),
          variable('D', { folder: 'Line2' })
        ],
        methods: [],
        // Les variables internes d'une alarme (ActiveState…) ne sont pas surveillées.
        alarms: [{ id: 'a1', name: 'High', folder: 'Line1/Motor', variable: 'B', high: 80 }]
      }
    )
    await client.connect(url)
    const result = await client.subscribeFolder(at('Line1'), 'Line1')
    expect(result).toEqual({ added: 3, found: 3, truncated: false })
    expect(client.status().monitored.sort()).toEqual(
      [at('Line1.A'), at('Line1.Motor.B'), at('Line1.Motor.Deep.C')].sort()
    )
    expect(client.status().labels[at('Line1.Motor.Deep.C')]).toBe('Line1/Motor/Deep/C')
    expect((await client.folderVariables(at('Line1'), '', 2)).truncated).toBe(true)

    expect(await client.unsubscribeFolder(at('Line1.Motor'))).toEqual({ removed: 2 })
    expect(client.status().monitored).toEqual([at('Line1.A')])
  })
})

describe('Dossier racine d’une version antérieure', () => {
  it('reprend le dossier racine dans le chemin des éléments, sans changer leurs NodeId', async () => {
    const legacy = {
      rootFolder: 'Simulation',
      variables: [variable('A', { folder: 'Line1' }), variable('B', { folder: '' })]
    }
    expect(liftRootFolder(legacy)).toEqual({
      variables: [variable('A', { folder: 'Simulation/Line1' }), variable('B', { folder: 'Simulation' })]
    })
    expect(liftRootFolder(EXAMPLE_SERVER_CONFIG)).toBe(EXAMPLE_SERVER_CONFIG)
    const config = { instances: [{ id: 's', role: 'server', name: 'S' }], 'server:s': legacy }
    expect(migrateConfig(config)['server:s']).not.toHaveProperty('rootFolder')
    expect(migrateConfig(migrateConfig(config))).toEqual(migrateConfig(config))

    // Démarrage avec l'ancienne configuration (pilotage IA, fichier importé) : mêmes NodeId.
    await start({}, { ...legacy, methods: [], alarms: [] })
    await client.connect(url)
    expect((await client.read(nodeId('Line1.A'))).statusCode).toBe('Good')
    expect((await client.read(nodeId('B'))).statusCode).toBe('Good')
  })
})

describe('Méthodes', () => {
  it('appelle des méthodes (variables, écho, échec) et les modifie à chaud', async () => {
    const status = await start()
    await client.connect(url)
    const method = nodeId('SetLabel')

    const info = await client.methodInfo(method)
    expect(info.objectId).toBe('ns=1;s=Simulation')
    expect(info.inputs.map((a) => [a.name, a.builtIn, a.type])).toEqual([['Label', 'String', 'String']])
    const counter = status.config.variables.find((v) => v.name === 'Counter')
    server.upsertVariable({ ...counter, simulation: 'none' })
    server.setValue(counter.id, 12)
    const result = await client.call(method, ['hello'])
    expect(result).toEqual({ statusCode: 'Good', outputs: [{ name: 'Counter', value: 12 }] })
    expect((await client.read(nodeId('Label'))).value).toBe('hello')

    const echo = {
      id: 'echo',
      name: 'Echo',
      folder: 'Simulation',
      inputs: [
        { name: 'A', dataType: 'Double', array: false },
        { name: 'B', dataType: 'String', array: true }
      ],
      outputs: [
        { name: 'A', dataType: 'Double', array: false },
        { name: 'B', dataType: 'String', array: true }
      ],
      behavior: 'echo'
    }
    server.upsertMethod(echo)
    expect((await client.call(nodeId('Echo'), ['1.5', 'x, y'])).outputs.map((o) => o.value)).toEqual([1.5, ['x', 'y']])

    server.upsertMethod({ ...echo, behavior: 'fail', statusCode: 'BadInvalidState' })
    expect((await client.call(nodeId('Echo'), ['1', ''])).statusCode).toBe('BadInvalidState')

    expect(await errorOf(() => server.upsertMethod({ ...echo, id: 'other', name: 'Label' }))).toBe(
      t('opcua.errors.exists', { name: 'Simulation/Label' })
    )
    server.removeMethod('echo')
    expect(await errorOf(client.call(nodeId('Echo'), []))).not.toBe('OK')
  })
})

describe('Alarmes et événements', () => {
  it('signale, acquitte et lève une alarme à seuils, et transmet les événements', async () => {
    const status = await start()
    const temperature = status.config.variables.find((v) => v.name === 'Temperature')
    server.upsertVariable({ ...temperature, simulation: 'none' })
    server.setValue(temperature.id, 20)
    await client.connect(url)
    await client.subscribeEvents()
    expect(client.status().events).toBe(true)

    server.setValue(temperature.id, 25)
    const alarm = await waitFor(() => events.find((e) => e.conditionName === 'TemperatureAlarm' && e.active))
    expect(alarm.acked).toBe(false)
    expect(alarm.severity).toBeGreaterThan(0)
    expect(await client.acknowledge(alarm.conditionId, alarm.eventId)).toBe('Good')
    await waitFor(() => events.find((e) => e.conditionId === alarm.conditionId && e.active && e.acked))

    // Seuil relevé à chaud : l'alarme repasse à l'état normal.
    const def = status.config.alarms[0]
    server.upsertAlarm({ ...def, highHigh: 50, high: 40 })
    await waitFor(() => events.find((e) => e.conditionId === alarm.conditionId && e.active === false))

    server.raiseEvent({ message: 'Bonjour', severity: 700 })
    const event = await waitFor(() => events.find((e) => e.message === 'Bonjour'))
    expect(event).toMatchObject({ eventType: 'BaseEventType', severity: 700, sourceName: 'Server' })

    server.setValue(temperature.id, 60)
    await waitFor(() => events.filter((e) => e.conditionId === alarm.conditionId && e.active).length > 2)
    server.removeAlarm(def.id)
    expect(server.status().config.alarms).toHaveLength(0)
    await waitFor(() => events.find((e) => e.conditionId === alarm.conditionId && e.disabled))
    await client.unsubscribeEvents()
    expect(client.status().events).toBe(false)
  })
})

describe('Historique', () => {
  it('conserve et relit les valeurs des variables historisées', async () => {
    const status = await start()
    const temperature = status.config.variables.find((v) => v.name === 'Temperature')
    const from = Date.now() - 1000
    server.upsertVariable({ ...temperature, simulation: 'none' })
    for (const value of [1, 2, 3]) {
      server.setValue(temperature.id, value)
      await sleep(20)
    }
    await client.connect(url)
    expect((await client.read(nodeId('Temperature'))).historizing).toBe(true)
    expect((await client.read(nodeId('Label'))).historizing).toBe(false)
    const values = (await client.history(nodeId('Temperature'), from)).map((d) => d.value)
    expect(values.slice(-3)).toEqual([1, 2, 3])
    expect(await errorOf(client.history(nodeId('Label'), from))).not.toBe('OK')
  })
})

const NODESET = (requires = 'http://opcfoundation.org/UA/DI/') => `<?xml version="1.0" encoding="utf-8"?>
<UANodeSet xmlns="http://opcfoundation.org/UA/2011/03/UANodeSet.xsd">
  <NamespaceUris><Uri>urn:test:pump</Uri></NamespaceUris>
  <Models>
    <Model ModelUri="urn:test:pump" Version="1.0.0" PublicationDate="2026-01-01T00:00:00Z">
      <RequiredModel ModelUri="http://opcfoundation.org/UA/" Version="1.04.0" PublicationDate="2020-01-01T00:00:00Z"/>
      <RequiredModel ModelUri="${requires}" Version="1.00" PublicationDate="2020-01-01T00:00:00Z"/>
    </Model>
  </Models>
  <Aliases>
    <Alias Alias="Double">i=11</Alias>
    <Alias Alias="Organizes">i=35</Alias>
    <Alias Alias="HasComponent">i=47</Alias>
    <Alias Alias="HasTypeDefinition">i=40</Alias>
  </Aliases>
  <UAObject NodeId="ns=1;s=Pump" BrowseName="1:Pump">
    <DisplayName>Pump</DisplayName>
    <References>
      <Reference ReferenceType="Organizes" IsForward="false">i=85</Reference>
      <Reference ReferenceType="HasTypeDefinition">i=58</Reference>
    </References>
  </UAObject>
  <UAVariable NodeId="ns=1;s=Pump.Speed" BrowseName="1:Speed" DataType="Double" AccessLevel="3" UserAccessLevel="3">
    <DisplayName>Speed</DisplayName>
    <References>
      <Reference ReferenceType="HasComponent" IsForward="false">ns=1;s=Pump</Reference>
      <Reference ReferenceType="HasTypeDefinition">i=63</Reference>
    </References>
    <Value><Double xmlns="http://opcfoundation.org/UA/2008/02/Types.xsd">42.5</Double></Value>
  </UAVariable>
</UANodeSet>`

describe('Import NodeSet2', () => {
  it('décrit un fichier NodeSet2', () => {
    expect(describeNodeset(NODESET())).toEqual({
      namespaces: ['urn:test:pump'],
      models: ['urn:test:pump'],
      requires: ['http://opcfoundation.org/UA/', 'http://opcfoundation.org/UA/DI/']
    })
    expect(() => describeNodeset('<html/>')).toThrow(t('opcua.errors.notNodeset'))
  })

  it('charge le modèle importé et ses dépendances fournies avec node-opcua', async () => {
    const xml = NODESET()
    const status = await start({}, { nodesets: [{ id: 'n', name: 'pump.xml', xml, ...describeNodeset(xml) }] })
    expect(status.nodesets).toEqual(['pump.xml'])
    expect(status.config.nodesets).toBeUndefined()
    await client.connect(url)
    const pump = (await client.browse('i=85')).find((n) => n.displayName === 'Pump')
    const speed = (await client.browse(pump.nodeId)).find((n) => n.displayName === 'Speed')
    expect((await client.read(speed.nodeId)).value).toBe(42.5)
    expect((await client.browse('i=85')).some((n) => n.displayName === 'DeviceSet')).toBe(true) // modèle DI
    // Les variables simulées restent dans l'espace de noms 1.
    expect((await client.read(nodeId('Label'))).value).toBe('Sulfur')
  })

  it('signale un modèle requis introuvable', async () => {
    const xml = NODESET('urn:unknown')
    expect(await errorOf(start({}, { nodesets: [{ name: 'pump.xml', xml, ...describeNodeset(xml) }] }))).toBe(
      t('opcua.errors.missingModel', { uri: 'urn:unknown', name: 'pump.xml' })
    )
  })
})
