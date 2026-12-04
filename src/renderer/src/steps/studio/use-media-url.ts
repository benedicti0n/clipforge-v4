import { useEffect, useState } from 'react'
import { call } from '@renderer/lib/api'

export function useMediaUrl(path: string | null | undefined): string | null {
  const [resolved, setResolved] = useState<{ path: string; url: string } | null>(null)

  useEffect(() => {
    let alive = true
    if (!path) return
    void call(window.api.media.url(path))
      .then((url) => {
        if (alive) setResolved({ path, url })
      })
      .catch(() => {
        if (alive) setResolved(null)
      })
    return () => {
      alive = false
    }
  }, [path])

  return path && resolved?.path === path ? resolved.url : null
}
