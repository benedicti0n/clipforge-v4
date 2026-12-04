#!/usr/bin/env node
/**
 * ClipForge requires Node 22 on Apple Silicon. This runs before dev/test/build so a
 * wrong shell does not fail later with a confusing bundler error.
 */
const REQUIRED_MAJOR = 22
const REQUIRED_ARCH = 'arm64'

const major = Number(process.versions.node.split('.')[0])
const problems = []

if (major !== REQUIRED_MAJOR) {
  problems.push(`Node ${process.version} found, need Node 22.x`)
}
if (process.arch !== REQUIRED_ARCH) {
  problems.push(`process.arch is ${process.arch}, need ${REQUIRED_ARCH} (no Rosetta)`)
}

if (problems.length > 0) {
  console.error('\nClipForge preflight failed:')
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error('\nFix it with Homebrew node@22 and an arm64 shell:')
  console.error('  export PATH="/opt/homebrew/opt/node@22/bin:$PATH"\n')
  process.exit(1)
}

console.log(`[preflight] Node ${process.version} ${process.arch} — OK`)
