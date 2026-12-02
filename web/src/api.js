// Thin client for backend/server.py. Every call returns parsed JSON or throws an Error with the API's message.
async function call(path, { method = 'GET', json, form } = {}) {
  const opts = { method }
  if (json !== undefined) {
    opts.headers = { 'content-type': 'application/json' }
    opts.body = JSON.stringify(json)
  }
  if (form) opts.body = form
  const res = await fetch(`/api${path}`, opts)
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try { msg = (await res.json()).detail || msg } catch { /* not JSON */ }
    throw new Error(msg)
  }
  return res.json()
}

const upload = (file) => { const f = new FormData(); f.append('file', file); return f }

export const api = {
  samples: () => call('/samples'),
  loadDemo: () => call('/load/demo', { method: 'POST' }),
  loadSample: (name) => call(`/load/sample/${encodeURIComponent(name)}`, { method: 'POST' }),
  loadUpload: (file) => call('/load/upload', { method: 'POST', form: upload(file) }),
  editFinding: (sid, id, patch) => call(`/session/${sid}/finding/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch }),
  settings: (sid, patch) => call(`/session/${sid}/settings`, { method: 'PATCH', json: patch }),
  priceList: (sid, file) => call(`/session/${sid}/price-list`, { method: 'POST', form: upload(file) }),
  llmStatus: (ai) => call('/llm/status', { method: 'POST', json: ai }),
  aiPrices: (sid, ai) => call(`/session/${sid}/ai/prices`, { method: 'POST', json: ai }),
  aiRound3: (sid, ai) => call(`/session/${sid}/ai/round3`, { method: 'POST', json: ai }),
  simulate: (sid, params) => call(`/session/${sid}/simulate`, { method: 'POST', json: params }),
  job: (id) => call(`/jobs/${id}`),
  competitors: () => call('/competitors'),
  saveCompetitors: (rules, baseline) => call('/competitors', { method: 'PUT', json: { rules, baseline } }),
  interpret: (note, ai) => call('/competitors/interpret', { method: 'POST', json: { note, ...ai } }),
  history: (file) => call('/competitors/history', { method: 'POST', form: upload(file) }),
  exampleCsvUrl: '/api/competitors/example.csv',
  reportUrl: (sid, deadline) => `/api/session/${sid}/report.xlsx${deadline ? `?deadline=${deadline}` : ''}`,
}
