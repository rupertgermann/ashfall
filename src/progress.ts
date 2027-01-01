// The old 1,650 m course had its own record. Keep it separate from these runs.
const prefix = 'ashfall.v2.'

// Levels and daily routes keep separate records.
type RunId = number | `day.${number}`
export const runId = ({ level, day }: { level: number, day: number }): RunId => day ? `day.${day}` : level

export function createProgress(store: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {
  const unsaved = new Map<string, number>()

  function read(key: string) {
    const pending = unsaved.get(key)
    if (pending !== undefined) return pending
    try {
      const stored = Number(store().getItem(prefix + key))
      if (Number.isFinite(stored) && stored > 0) return stored
    } catch { /* Offline files and private tabs can disable storage. */ }
    return 0
  }
  function write(key: string, value: number) {
    try {
      store().setItem(prefix + key, String(value))
      unsaved.delete(key)
    } catch { unsaved.set(key, value) }
  }
  function unlocked() {
    const level = read('unlocked')
    return Number.isSafeInteger(level) && level > 0 ? level : 1
  }
  // Only people who make it down with the rider count towards the rescue record.
  const records = (id: RunId) => ({ best: read('best.' + id), mostSaved: read('saved.' + id) })
  function finish(id: RunId, time: number, saved: number) {
    if (typeof id === 'number' && id >= unlocked()) write('unlocked', id + 1)
    const { best, mostSaved } = records(id)
    const record = !best || time < best
    if (record) write('best.' + id, time)
    const savedRecord = saved > mostSaved
    if (savedRecord) write('saved.' + id, saved)
    return { record, savedRecord, ...records(id) }
  }
  return { unlocked, records, finish }
}
