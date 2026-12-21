export const LIMITS = Object.freeze({ lifetime: 300, daily: Infinity, visitorDaily: Infinity })
export function initQuota(storage) {
  storage.sql.exec('CREATE TABLE IF NOT EXISTS counters (id TEXT PRIMARY KEY, count INTEGER NOT NULL)')
}
export function reserveQuota(storage, day, visitor, tokenHash) {
  return storage.transactionSync(() => {
    const keys = ['lifetime', 'day:' + day, 'visitor:' + day + ':' + visitor, 'token:' + tokenHash]
    const caps = [LIMITS.lifetime, LIMITS.daily, LIMITS.visitorDaily, 1]
    for (let i = 0; i < keys.length; i++) {
      const row = [...storage.sql.exec('SELECT count FROM counters WHERE id = ?', keys[i])][0]
      if ((row?.count ?? 0) >= caps[i]) return false
    }
    for (const key of keys) {
      storage.sql.exec('INSERT INTO counters (id, count) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET count = count + 1', key)
    }
    return true
  })
}
