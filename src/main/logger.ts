import { appendFile, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

export class AppLogger {
  private readonly file: string
  constructor(private readonly logsDir: string) {
    const date = new Date().toISOString().slice(0, 10)
    this.file = join(logsDir, `clipforge-${date}.log`)
  }

  async init(): Promise<void> {
    await mkdir(this.logsDir, { recursive: true })
    const names = await readdir(this.logsDir).catch(() => [] as string[])
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000
    for (const name of names) {
      const match = /^clipforge-(\d{4}-\d{2}-\d{2})\.log$/.exec(name)
      if (!match) continue
      if (Date.parse(`${match[1]}T00:00:00Z`) < cutoff) {
        await rm(join(this.logsDir, name), { force: true }).catch(() => undefined)
      }
    }
    await this.log('app started')
  }

  log(line: string): void {
    const stamp = new Date().toISOString()
    void appendFile(this.file, `[${stamp}] ${line}\n`, 'utf8').catch(() => undefined)
  }

  path(): string {
    return this.file
  }
}
