import { describe, expect, it } from 'vitest'
import { formatEta, formatSpeed, parseYtDlpProgress } from '@main/services/ytdlp/progress'
import { buildDownloadArgs, parseYoutubeMetadata } from '@main/services/ytdlp'

describe('parseYtDlpProgress', () => {
  it('parses the machine-readable template', () => {
    expect(
      parseYtDlpProgress('download:clipforge:12.5%|1048576|8388608|8388608|524288|00:12')
    ).toEqual({
      percent: 12.5,
      downloadedBytes: 1_048_576,
      totalBytes: 8_388_608,
      speedBps: 524_288,
      etaSeconds: 12
    })
  })

  it('parses the prefix yt-dlp actually emits', () => {
    expect(parseYtDlpProgress('clipforge:NA|1048576|8388608|NA|524288|0')).toMatchObject({
      percent: 12.5,
      downloadedBytes: 1_048_576,
      totalBytes: 8_388_608
    })
  })

  it('uses the estimate when total bytes are NA and clamps percent', () => {
    expect(
      parseYtDlpProgress('download:clipforge:NA|4194304|NA|8388608|NA|00:00:05')
    ).toMatchObject({ percent: 50, totalBytes: 8_388_608, etaSeconds: 5 })
    expect(parseYtDlpProgress('download:clipforge:150|1|1|1|1|0')?.percent).toBe(100)
  })

  it('returns null for a line with no usable data', () => {
    expect(parseYtDlpProgress('download:clipforge:NA|NA|NA|NA|NA|NA')).toBeNull()
    expect(parseYtDlpProgress('not a progress line')).toBeNull()
  })

  it('parses the human fallback output', () => {
    expect(parseYtDlpProgress('[download]  12.3% of ~  8.00MiB at  512.00KiB/s ETA 00:12')).toEqual(
      {
        percent: 12.3,
        downloadedBytes: null,
        totalBytes: 8 * 1024 ** 2,
        speedBps: 512 * 1024,
        etaSeconds: 12
      }
    )
  })
})

describe('progress formatting', () => {
  it('formats speed and ETA', () => {
    expect(formatSpeed(1024 ** 2 * 2.5)).toBe('2.5 MB/s')
    expect(formatSpeed(null)).toBe('—')
    expect(formatEta(65)).toBe('1:05')
    expect(formatEta(3_725)).toBe('1:02:05')
  })
})

describe('YouTube metadata parser', () => {
  it('normalizes yt-dlp metadata and file size', () => {
    const meta = parseYoutubeMetadata({
      id: 'dQw4w9WgXcQ',
      title: ' A test video ',
      channel: ' Creator ',
      duration: 63.4,
      thumbnail: 'https://i.ytimg.com/vi/x/hqdefault.jpg',
      webpage_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      formats: [{ filesize: 1_000_000 }, { filesize_approx: 2_000_000 }]
    })
    expect(meta).toMatchObject({
      videoId: 'dQw4w9WgXcQ',
      title: 'A test video',
      channel: 'Creator',
      durationMs: 63_400,
      filesizeApprox: 2_000_000
    })
  })

  it('sums the formats requested by the download selector', () => {
    const meta = parseYoutubeMetadata({
      id: 'dQw4w9WgXcQ',
      duration: 117,
      requested_formats: [
        { format_id: '136', filesize: 2_991_122, tbr: 204.521 },
        { format_id: '140', filesize_approx: 1_895_911, tbr: 129.526 }
      ],
      formats: [{ filesize_approx: 50_000_000 }]
    })
    expect(meta.filesizeApprox).toBe(4_887_033)
  })

  it('falls back to duration × tbr when requested sizes are missing', () => {
    const meta = parseYoutubeMetadata({
      id: 'dQw4w9WgXcQ',
      duration: 100,
      tbr: 800,
      requested_formats: [
        { format_id: '136', tbr: 600 },
        { format_id: '140', tbr: 200 }
      ]
    })
    expect(meta.filesizeApprox).toBe(10_000_000)
  })

  it('only uses the max format as a last resort', () => {
    const meta = parseYoutubeMetadata({
      id: 'dQw4w9WgXcQ',
      formats: [{ filesize: 3_000_000 }, { filesize_approx: 4_000_000 }]
    })
    expect(meta.filesizeApprox).toBe(4_000_000)
  })

  it('rejects unexpected metadata', () => {
    expect(() => parseYoutubeMetadata({ title: 'no id' })).toThrow('unexpected')
  })
})

describe('buildDownloadArgs', () => {
  it('requests H.264/AAC mp4 with progress and no playlist', () => {
    const args = buildDownloadArgs('https://youtu.be/x', '/tmp/source.%(ext)s')
    expect(args).toContain('--no-playlist')
    expect(args).toContain('--merge-output-format')
    expect(args).toContain('mp4')
    expect(args).toContain('--progress-template')
    expect(args.join(' ')).toContain('vcodec^=avc1')
    expect(args.at(-1)).toBe('https://youtu.be/x')
  })
})
