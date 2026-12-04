import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MediaServer } from '@main/media-server'

let root: string
let sensitiveDir: string
let file: string
let externalFile: string
let extraFiles: string[]
let server: MediaServer

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-media-'))
  sensitiveDir = await mkdtemp(join(tmpdir(), 'clipforge-userdata-'))
  file = join(root, 'sample.mp4')
  externalFile = join(sensitiveDir, 'referenced-upload.mp4')
  extraFiles = []
  await writeFile(file, Buffer.alloc(1_000, 7))
  await writeFile(externalFile, Buffer.alloc(64, 3))
  await writeFile(join(sensitiveDir, 'settings.json'), '{"lastProjectId":"secret"}')
  await writeFile(join(sensitiveDir, 'secrets.bin'), 'encrypted')
  server = new MediaServer({
    getRoots: () => [root],
    getExtraAllowedFiles: () => extraFiles,
    token: 'test-token'
  })
  await server.start()
})

afterAll(async () => {
  await server.stop()
  await rm(root, { recursive: true, force: true })
  await rm(sensitiveDir, { recursive: true, force: true })
})

describe('MediaServer', () => {
  it('serves a whole file with the right content type', async () => {
    const response = await fetch(server.urlFor(file))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-length')).toBe('1000')
    expect((await response.arrayBuffer()).byteLength).toBe(1_000)
  })

  it('serves a byte range with 206', async () => {
    const response = await fetch(server.urlFor(file), { headers: { Range: 'bytes=0-99' } })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 0-99/1000')
    expect(response.headers.get('content-length')).toBe('100')
    const body = Buffer.from(await response.arrayBuffer())
    expect(body).toHaveLength(100)
    expect(body.every((byte) => byte === 7)).toBe(true)
  })

  it('supports suffix ranges', async () => {
    const response = await fetch(server.urlFor(file), { headers: { Range: 'bytes=-50' } })
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 950-999/1000')
  })

  it('responds to HEAD without a body', async () => {
    const response = await fetch(server.urlFor(file), { method: 'HEAD' })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-length')).toBe('1000')
    expect(await response.text()).toBe('')
  })

  it('rejects files outside the allowed roots', async () => {
    const outside = server.urlFor('/etc/hosts')
    const response = await fetch(outside)
    expect(response.status).toBe(403)
  })

  it('never serves userData settings or secrets', async () => {
    for (const name of ['settings.json', 'secrets.bin']) {
      const response = await fetch(server.urlFor(join(sensitiveDir, name)))
      expect(response.status).toBe(403)
    }
  })

  it('serves a single explicitly granted external reference upload', async () => {
    const denied = await fetch(server.urlFor(externalFile))
    expect(denied.status).toBe(403)

    extraFiles = [externalFile]
    const allowed = await fetch(server.urlFor(externalFile))
    expect(allowed.status).toBe(200)
    expect((await allowed.arrayBuffer()).byteLength).toBe(64)

    const secretsStillDenied = await fetch(server.urlFor(join(sensitiveDir, 'secrets.bin')))
    expect(secretsStillDenied.status).toBe(403)
    extraFiles = []
  })

  it('hides files behind an invalid token', async () => {
    const url = `${server.address().baseUrl}/media/wrong-token/${encodeURIComponent(file)}`
    const response = await fetch(url)
    expect(response.status).toBe(404)
  })

  it('returns 416 for unsatisfiable ranges', async () => {
    const response = await fetch(server.urlFor(file), { headers: { Range: 'bytes=5000-6000' } })
    expect(response.status).toBe(416)
    expect(response.headers.get('content-range')).toBe('bytes */1000')
  })
})
