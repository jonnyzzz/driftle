// Transport prototype. The caller owns consent, secure storage and scheduling.
const origin = 'https://api.driftle.dev'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const positive = n => Number.isSafeInteger(n) && n > 0
const count = n => n === null || (Number.isSafeInteger(n) && n >= 0)
const exact = (obj, fields) => obj && typeof obj === 'object' &&
  Object.keys(obj).sort().join(' ') === fields.split(' ').sort().join(' ') &&
  fields.split(' ').every(k => Object.hasOwn(obj, k))

function validateSnapshot(s) {
  const valid = exact(s, 'version sequence observedAt stashes trees') &&
    s.version === 1 && positive(s.sequence) && count(s.stashes) &&
    typeof s.observedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s.observedAt) &&
    Number.isFinite(Date.parse(s.observedAt)) && Array.isArray(s.trees) && s.trees.length <= 256 &&
    s.trees.every(t => exact(t, 'id stateId actor head locked prunable error staged unstaged untracked conflicts ahead behind') &&
      typeof t.id === 'string' && /^T[1-9]\d*$/.test(t.id) && typeof t.stateId === 'string' && uuid.test(t.stateId) &&
      ['agent','human','unknown'].includes(t.actor) && ['branch','detached','unborn','unknown'].includes(t.head) &&
      typeof t.locked === 'boolean' && typeof t.prunable === 'boolean' &&
      [null,'missing','denied','timeout','git'].includes(t.error) &&
      [t.staged,t.unstaged,t.untracked,t.conflicts,t.ahead,t.behind].every(count)) &&
    new Set(s.trees.map(t => t.id)).size === s.trees.length
  if (!valid) throw Error('Invalid count-only snapshot')
}

async function request(path, method, body, bearer) {
  const headers = { Accept: 'application/json' }
  if (body) headers['Content-Type'] = 'application/json'
  if (bearer) headers.Authorization = 'Bearer ' + bearer
  const res = await fetch(origin + path, {
    method, headers, body, redirect: 'error', credentials: 'omit',
    cache: 'no-store', signal: AbortSignal.timeout(15000)
  })
  if (!res.ok) throw Object.assign(Error('Driftle HTTP ' + res.status), {status: res.status})
  return res.status === 204 ? undefined : res.json()
}

async function exchange(path, payload) {
  const result = await request(path, 'POST', JSON.stringify(payload))
  if (!result || typeof result.installationId !== 'string' || !uuid.test(result.installationId) ||
      !positive(result.expiresIn) || result.expiresIn > 900 ||
      ![result.accessToken,result.refreshToken].every(s => typeof s === 'string' && /^\S+$/.test(s))) {
    throw Error('Invalid installation credentials')
  }
  return result
}

export const enroll = code => exchange('/v1/enroll', {code})
export const refresh = refreshToken => exchange('/v1/token', {refreshToken})

export function installation(accessToken, previous = null) {
  if (typeof accessToken !== 'string' || !accessToken) throw Error('Missing token')
  let policy = previous
  let validUntil = 0
  return {
    async readConfig() {
      validUntil = 0
      const next = await request('/v1/config', 'GET', undefined, accessToken)
      if (!exact(next, 'version revision paused minReportSeconds allowDetails') ||
          next.version !== 1 || !positive(next.revision) ||
          typeof next.paused !== 'boolean' || typeof next.allowDetails !== 'boolean' ||
          !positive(next.minReportSeconds) || next.minReportSeconds < 60 || next.minReportSeconds > 3600 ||
          (policy && (next.revision < policy.revision ||
            (next.revision === policy.revision && Object.keys(next).some(k => next[k] !== policy[k]))))) {
        throw Error('Invalid configuration')
      }
      policy = Object.freeze(next)
      validUntil = Date.now() + 900000
      return policy
    },
    async report(cloneId, snapshot) {
      if (!policy || policy.paused || Date.now() >= validUntil) throw Error('Reporting paused')
      if (typeof cloneId !== 'string' || !uuid.test(cloneId)) throw Error('Invalid clone ID')
      const body = JSON.stringify(snapshot)
      if (Buffer.byteLength(body) > 65536) throw Error('Snapshot too large')
      validateSnapshot(JSON.parse(body))
      await request('/v1/clones/' + cloneId, 'PUT', body, accessToken)
    }
  }
}
