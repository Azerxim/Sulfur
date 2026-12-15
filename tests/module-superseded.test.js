import fs from 'fs/promises'
import path from 'path'
import { describe, expect, it, vi } from 'vitest'
import { APP_VERSION } from '@shared/app'
import { tempDir } from './helpers'

vi.mock('electron', () => ({ protocol: {} }))
const { loadModulePackages } = await import('../src/main/module-packages')

describe('Modules externes intégrés à Sulfur', () => {
  it('écarte le paquet Siemens S7 Enhanced, désormais dans le module Siemens S7', async () => {
    const tmp = await tempDir('superseded')
    try {
      const dir = path.join(tmp.dir, 's7-enhanced')
      await fs.mkdir(dir)
      await fs.writeFile(
        path.join(dir, 'module.json'),
        JSON.stringify({ id: 's7-enhanced', name: 'Siemens S7 Enhanced', version: '0.2.0', main: 'main.js' })
      )
      // Son code ne doit pas être chargé : un import échouerait.
      const importModule = vi.fn(() => Promise.reject(new Error('chargé à tort')))
      const { modules, rejected } = await loadModulePackages(tmp.dir, { appVersion: APP_VERSION, importModule })
      expect(modules).toEqual([])
      expect(importModule).not.toHaveBeenCalled()
      expect(rejected).toEqual([
        {
          id: 's7-enhanced',
          name: 'Siemens S7 Enhanced',
          version: '0.2.0',
          reason: 'superseded',
          params: { module: 'Siemens S7', version: '0.8' }
        }
      ])
    } finally {
      await tmp.cleanup()
    }
  })
})
