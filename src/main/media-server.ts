import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { isAbsolute, resolve } from 'node:path'
import { AppError } from '@shared/errors'
import { contentTypeFor, isPathInside, parseRange } from './media/path-guard'

export interface MediaServerOptions {
  getRoots: () => string[]
  /** Explicit external files (e.g. reference-mode uploads) allowed in addition to roots. */
  getExtraAllowedFiles?: () => string[] | Promise<string[]>
  token?: string
  host?: string
}

export interface MediaServerAddress {
  port: number
  token: string
  baseUrl: string
}

function tokensEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/**
 * Tiny token-protected HTTP server for local media. It only serves files inside the
 * configured roots and supports single HTTP byte ranges for <video> scrubbing.
 */
export class MediaServer {
  private server: Server | null = null
  private readonly token: string
  private readonly host: string
  port = 0

  constructor(private readonly options: MediaServerOptions) {
    this.token = options.token ?? randomBytes(24).toString('base64url')
    this.host = options.host ?? '127.0.0.1'
  }

  async start(): Promise<MediaServerAddress> {
    if (this.server) {
      return this.address()
    }

    const server = createServer((request, response) => {
      void this.handle(request, response)
    })
    this.server = server

    await new Promise<void>((resolvePromise, reject) => {
      const onError = (error: Error): void => {
        server.off('listening', onListening)
        reject(error)
      }
      const onListening = (): void => {
        server.off('error', onError)
        resolvePromise()
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(0, this.host)
    })

    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new AppError('MEDIA_SERVER_FAILED', 'MediaServer did not receive a TCP port')
    }
    this.port = address.port
    return this.address()
  }

  address(): MediaServerAddress {
    if (!this.port) {
      throw new AppError('MEDIA_SERVER_NOT_STARTED', 'MediaServer is not running')
    }
    return {
      port: this.port,
      token: this.token,
      baseUrl: `http://${this.host}:${this.port}`
    }
  }

  urlFor(absolutePath: string): string {
    if (!isAbsolute(absolutePath)) {
      throw new AppError('INVALID_MEDIA_PATH', 'MediaServer URLs require an absolute file path')
    }
    return `${this.address().baseUrl}/media/${this.token}/${encodeURIComponent(absolutePath)}`
  }

  async stop(): Promise<void> {
    const server = this.server
    if (!server) return
    this.server = null
    this.port = 0
    await new Promise<void>((resolvePromise) => {
      server.close(() => resolvePromise())
    })
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Headers', 'Range')
    response.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Range, Accept-Ranges, Content-Length'
    )

    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' })
      response.end()
      return
    }

    const pathname = (request.url ?? '/').split('?')[0] ?? '/'
    const mediaPrefix = '/media/'
    if (!pathname.startsWith(mediaPrefix)) {
      this.notFound(response)
      return
    }

    const route = pathname.slice(mediaPrefix.length)
    const separator = route.indexOf('/')
    if (separator < 0) {
      this.notFound(response)
      return
    }
    const routeToken = route.slice(0, separator)
    if (!tokensEqual(routeToken, this.token)) {
      this.notFound(response)
      return
    }

    const rawPath = route.slice(separator + 1)
    let requestedPath: string
    try {
      requestedPath = decodeURIComponent(rawPath)
    } catch {
      response.writeHead(400)
      response.end('Bad path encoding')
      return
    }

    if (!requestedPath || !isAbsolute(requestedPath)) {
      response.writeHead(403)
      response.end('MediaServer only serves absolute paths')
      return
    }

    const resolvedPath = resolve(requestedPath)
    let realFile: string
    try {
      realFile = await realpath(resolvedPath)
    } catch {
      this.notFound(response)
      return
    }

    const allowedRoots = await Promise.all(
      this.options.getRoots().map(async (root) => {
        try {
          return await realpath(root)
        } catch {
          return resolve(root)
        }
      })
    )

    if (!allowedRoots.some((root) => isPathInside(root, realFile))) {
      const extras = (await this.options.getExtraAllowedFiles?.()) ?? []
      const extraRealPaths = await Promise.all(
        extras.map(async (extra) => {
          try {
            return await realpath(extra)
          } catch {
            return resolve(extra)
          }
        })
      )
      if (!extraRealPaths.includes(realFile)) {
        response.writeHead(403)
        response.end('Path is outside the allowed media roots')
        return
      }
    }

    let fileSize: number
    try {
      const info = await stat(realFile)
      if (!info.isFile()) {
        this.notFound(response)
        return
      }
      fileSize = info.size
    } catch {
      this.notFound(response)
      return
    }

    const range = parseRange(request.headers.range, fileSize)
    if (!range.ok && range.reason === 'invalid') {
      response.writeHead(416, { 'Content-Range': `bytes */${fileSize}` })
      response.end()
      return
    }
    if (!range.ok && range.reason === 'unsatisfiable') {
      response.writeHead(416, { 'Content-Range': `bytes */${fileSize}` })
      response.end()
      return
    }

    const headers: Record<string, string | number> = {
      'Content-Type': contentTypeFor(realFile),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Content-Length': range.ok ? range.end - range.start + 1 : fileSize
    }

    if (!range.ok) {
      response.writeHead(200, headers)
      this.sendBody(request, response, realFile)
      return
    }

    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${fileSize}`
    response.writeHead(206, headers)
    this.sendBody(request, response, realFile, range.start, range.end)
  }

  private sendBody(
    request: IncomingMessage,
    response: ServerResponse,
    file: string,
    start?: number,
    end?: number
  ): void {
    if (request.method === 'HEAD') {
      response.end()
      return
    }

    const stream = createReadStream(file, start === undefined ? undefined : { start, end })
    stream.on('error', () => {
      if (!response.headersSent) {
        response.writeHead(500)
      }
      response.destroy()
    })
    stream.pipe(response)
  }

  private notFound(response: ServerResponse): void {
    response.writeHead(404)
    response.end('Not found')
  }
}
