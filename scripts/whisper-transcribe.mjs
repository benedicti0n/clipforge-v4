import { writeFileSync } from 'node:fs'
import { toCaptions, transcribe } from '@remotion/install-whisper-cpp'

const payload = JSON.parse(process.argv[2] ?? '{}')
const {
  inputPath,
  whisperPath,
  whisperCppVersion,
  model,
  modelFolder,
  language,
  resultPath,
  additionalArgs
} = payload

if (!inputPath || !whisperPath || !whisperCppVersion || !model || !resultPath) {
  console.error('missing transcription arguments')
  process.exit(2)
}

function wordsFromSegments(transcription) {
  const words = []
  for (const item of transcription) {
    const parts = item.text.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) continue
    const weights = parts.map((part) => Math.max(1, part.length))
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    const duration = Math.max(0, item.offsets.to - item.offsets.from)
    let cursor = item.offsets.from
    parts.forEach((part, index) => {
      const share =
        index === parts.length - 1 ? item.offsets.to - cursor : (duration * weights[index]) / total
      const end = Math.min(item.offsets.to, Math.round(cursor + share))
      words.push({
        text: part,
        startMs: cursor,
        endMs: Math.max(cursor, end),
        confidence: null
      })
      cursor = Math.max(cursor, end)
    })
  }
  return words
}

async function runTranscribe(tokenLevelTimestamps) {
  return transcribe({
    inputPath,
    whisperPath,
    whisperCppVersion,
    model,
    modelFolder,
    tokenLevelTimestamps,
    splitOnWord: true,
    language: language === 'auto' ? null : language,
    flashAttention: true,
    additionalArgs,
    printOutput: true,
    onProgress: (progress) => {
      console.log(`__CLIPFORGE_PROGRESS__:${progress}`)
    }
  })
}

try {
  let output
  let approximate = false
  try {
    output = await runTranscribe(true)
  } catch (error) {
    console.error(
      `Token-level timestamps failed (${error instanceof Error ? error.message : String(error)}). Retrying once without DTW.`
    )
    output = await runTranscribe(false)
    approximate = true
  }

  const words = approximate
    ? wordsFromSegments(output.transcription)
    : toCaptions({ whisperCppOutput: output }).captions.map((caption) => ({
        text: caption.text,
        startMs: caption.startMs,
        endMs: caption.endMs,
        confidence: caption.confidence
      }))

  writeFileSync(
    resultPath,
    JSON.stringify(
      {
        language: output.result.language,
        systeminfo: output.systeminfo,
        approximate,
        words
      },
      null,
      2
    )
  )
  console.log(`__CLIPFORGE_RESULT__:${resultPath}`)
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
}
