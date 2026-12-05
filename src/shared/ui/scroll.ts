export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = 48
): boolean {
  return scrollHeight - scrollTop - clientHeight < threshold
}
