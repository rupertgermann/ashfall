// The old 1,650 m course had its own record. Keep it separate from these runs.
const prefix = 'ashfall.v2.'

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
  const mostSaved = (level: number) => read('saved.' + level)
  function finish(level: number, time: number, saved: number) {
    if (level >= unlocked()) write('unlocked', level + 1)
    const key = 'best.' + level
    const previous = read(key)
    const record = !previous || time < previous
    if (record) write(key, time)
    const savedRecord = saved > mostSaved(level)
    if (savedRecord) write('saved.' + level, saved)
    return { record, best: record ? time : previous, savedRecord, mostSaved: mostSaved(level) }
  }
  return { unlocked, mostSaved, finish }
}
