const JSON_HEADERS = { accept: 'application/json', 'content-type': 'application/json' }
const API_BASE = 'api/v1'

export async function api(path, options = {}) {
  const method = options.method || 'GET'
  const headers = { ...JSON_HEADERS, ...(options.headers || {}) }
  if (!['GET','HEAD','OPTIONS'].includes(method.toUpperCase())) headers['x-taskflow-request'] = '1'
  const response = await fetch(`${API_BASE}/${path}`, { ...options, method, headers, cache:'no-store' })
  if (response.status === 204) return null
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error || `Request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return body
}
