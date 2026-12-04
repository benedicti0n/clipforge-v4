import { installWhisperCpp } from '@remotion/install-whisper-cpp'

const [to, version] = process.argv.slice(2)
if (!to || !version) {
  console.error('usage: whisper-install.mjs <destination> <whisper.cpp version>')
  process.exit(2)
}

try {
  const result = await installWhisperCpp({ to, version, printOutput: true })
  console.log(`__CLIPFORGE_INSTALL_DONE__:${result.alreadyExisted ? 'existing' : 'installed'}`)
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
}
