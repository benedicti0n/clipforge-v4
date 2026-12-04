import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SecretStore, type Encryptor } from '@main/stores/secret-store'

const fakeEncryptor: Encryptor = {
  isAvailable: () => true,
  encryptString: (value) => Buffer.from(`encrypted:${value}`, 'utf8'),
  decryptString: (value) => value.toString('utf8').replace(/^encrypted:/, '')
}

let directory: string
let file: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'clipforge-secrets-'))
  file = join(directory, 'secrets.bin')
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('SecretStore', () => {
  it('stores an encrypted value and lists only the last four characters', async () => {
    const store = new SecretStore(file, fakeEncryptor)
    await store.init()
    const list = await store.add('OpenRouter main', 'sk-or-v1-abcdef1234')
    expect(list).toEqual([{ name: 'OpenRouter main', last4: '1234', active: true }])

    const raw = await readFile(file, 'utf8')
    expect(raw).not.toContain('sk-or-v1-abcdef1234')
    expect(raw).toContain(Buffer.from('encrypted:sk-or-v1-abcdef1234').toString('base64'))
  })

  it('returns the active secret only through getActive', async () => {
    const store = new SecretStore(file, fakeEncryptor)
    await store.init()
    await store.add('work', 'sk-work-9999')
    await store.add('personal', 'sk-home-1111')
    expect((await store.list()).map((entry) => entry.name)).toEqual(['personal', 'work'])

    await store.setActive('work')
    expect(await store.getActive()).toEqual({ name: 'work', value: 'sk-work-9999' })
    await store.setActive('personal')
    expect((await store.list()).find((entry) => entry.name === 'personal')?.active).toBe(true)
  })

  it('promotes another secret when the active one is removed', async () => {
    const store = new SecretStore(file, fakeEncryptor)
    await store.init()
    await store.add('first', 'value-1111')
    await store.add('second', 'value-2222')
    await store.setActive('first')
    const list = await store.remove('first')
    expect(list).toHaveLength(1)
    expect(list[0]?.active).toBe(true)
    expect((await store.getActive())?.name).toBe('second')
  })

  it('persists across instances', async () => {
    const store = new SecretStore(file, fakeEncryptor)
    await store.init()
    await store.add('persisted', 'secret-0001')

    const reopened = new SecretStore(file, fakeEncryptor)
    await reopened.init()
    expect((await reopened.getActive())?.value).toBe('secret-0001')
  })

  it('rejects unknown active names and unavailable keychains', async () => {
    const store = new SecretStore(file, fakeEncryptor)
    await store.init()
    await expect(store.setActive('missing')).rejects.toThrow('No stored secret')

    const unavailable = new SecretStore(join(directory, 'other.bin'), {
      ...fakeEncryptor,
      isAvailable: () => false
    })
    await unavailable.init()
    await expect(unavailable.add('key', 'value')).rejects.toThrow('safeStorage is not available')
  })
})
