// Runs inside each iframe BEFORE the app: virtual clock + replay of the recorded session.
(() => {
  const q = new URLSearchParams(location.search), S = (q.get('ev') ? { ...parent.SESSION, ev: parent.SESSION[q.get('ev')] } : parent.SESSION), page = q.get('p'), T0 = +q.get('t')
  document.documentElement.dataset.theme = q.get('theme') || 'dark'
  const store = new Map(Object.entries({ 'sulfur:lastPage': page, 'sulfur:tab:simulator': q.get('tab') || 'faults', 'sulfur:collapsed:opcua.server.security': '1' }))
  Storage.prototype.getItem = k => store.get(k) ?? null; Storage.prototype.setItem = (k, v) => void store.set(k, String(v)); Storage.prototype.removeItem = k => void store.delete(k)
  let now = T0, seq = 1; const timers = new Map(), RD = Date, rafs = new Map(), perf0 = T0
  class VD extends RD { constructor(...a) { a.length ? super(...a) : super(now) } static now() { return now } }
  window.Date = VD; performance.now = () => now - perf0
  const add = (f, d, rep, a) => { const id = seq++; timers.set(id, { at: now + (d || 0), f, rep: rep ? Math.max(1, d || 1) : 0, a }); return id }
  const realTO = window.setTimeout.bind(window)
  window.setTimeout = (f, d, ...a) => add(f, d, false, a); window.setInterval = (f, d, ...a) => add(f, d, true, a)
  window.clearTimeout = window.clearInterval = id => timers.delete(id)
  window.requestAnimationFrame = f => { const id = seq++; rafs.set(id, f); return id }; window.cancelAnimationFrame = id => rafs.delete(id)
  const subs = [], ov = new Map()
  const find = (c, a, t) => { const L = S.inv[c + JSON.stringify(a)] || S.inv[c + '*']; if (!L) return null; let r = L[0]; for (const x of L) { if (x.t > t) break; r = x } return r.r }
  window.sulfur = {
    initialPreferences: { language: q.get('lang') || 'en', theme: q.get('theme') || 'dark' },
    invoke: async (c, ...a) => {
      if (c === 'trends:data') return S.rows.filter(r => r.t <= now)
      if (/config:save|setTheme|setLanguage/.test(c)) return null
      const r = find(c, a, now); if (!r) { (parent.MISS ||= new Set()).add(c + JSON.stringify(a)); return null }
      if (r.e) throw new Error(r.e); return structuredClone(r.d)
    },
    on: (c, f) => { const s = [c, f]; subs.push(s); return () => subs.splice(subs.indexOf(s), 1) }
  }
  let ei = S.ev.findIndex(e => e.t > T0); if (ei < 0) ei = S.ev.length
  const mc = () => new Promise(r => { const m = new MessageChannel(); m.port1.onmessage = () => r(); m.port2.postMessage(0) })
  window.__settle = async (n = 4) => { for (let i = 0; i < n; i++) await mc() }
  window.__to = async t => {
    const target = T0 + t
    // coalesce trend samples: a single React update per video frame
    const batch = []; let cnt = 0
    while (ei < S.ev.length && S.ev[ei].t <= target) { const e = S.ev[ei++]; if (e.c === 'trends:samples') { batch.push(...e.p.rows); cnt = e.p.count; continue } now = e.t; subs.forEach(([c, f]) => c === e.c && f(e.p)) }
    if (batch.length) subs.forEach(([c, f]) => c === 'trends:samples' && f({ rows: batch, count: cnt }))
    for (let g = 0; g < 400; g++) { let m = null; for (const [id, x] of timers) if (x.at <= target && (!m || x.at < m[1].at)) m = [id, x]; if (!m) break; const [id, x] = m; now = Math.max(now, x.at); x.rep ? (x.at += x.rep) : timers.delete(id); x.f(...x.a) }
    now = Math.max(now, target)
    const R = [...rafs.values()]; rafs.clear(); R.forEach(f => f(now - perf0))
    await __settle(5)
  }
})()
