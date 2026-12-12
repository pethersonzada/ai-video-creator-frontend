// Same-origin local API; only a CSRF capability reaches the browser, never OAuth tokens.
let csrf;
const base = '/local-codex';
export async function request(path, data, signal) {
  if (!csrf) {
    const r = await fetch(base + '/session', { signal, cache: 'no-store' });
    if (!r.ok || !r.headers.get('content-type')?.includes('application/json'))
      throw Error('Codex disponível apenas no serviço local (consulte SETUP.md).');
    csrf = (await r.json()).csrf;
    if (!csrf) throw Error('Serviço local indisponível.');
  }
  const r = await fetch(base + path, { signal, cache: 'no-store', headers: {
    'X-Local-Session': csrf, ...(data !== undefined && {'Content-Type': 'application/json'})
  }, ...(data !== undefined && {method: 'POST', body: JSON.stringify(data)}) });
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw Error('Serviço local indisponível.');
  const result = await r.json();
  if (!r.ok) {
    if (r.status === 403) csrf = undefined;
    throw Error(result.error || 'Falha no serviço local.');
  }
  return result;
}
const pause = () => new Promise(resolve => setTimeout(resolve, 750));
export async function connect(status) {
  await request('/auth', {});
  for (;;) {
    const auth = await request('/auth');
    status(auth.message);
    if (auth.state === 'completed') return;
    if (auth.state === 'failed') throw Error(auth.message);
    await pause();
  }
}
export async function generate(theme, model, status, signal) {
  // Do not abort submission: obtain ID so a concurrent cancel can reach the server.
  signal.throwIfAborted();
  const {id} = await request('/jobs', {theme, model, planOnlyConfirmed: true});
  try {
    for (;;) {
      signal.throwIfAborted();
      const job = await request('/jobs/' + id, undefined, signal);
      status(job.message);
      if (job.state === 'completed') return job.board;
      if (job.state === 'failed' || job.state === 'cancelled') throw Error(job.message);
      await pause();
    }
  } finally {
    if (signal.aborted) await request('/jobs/' + id + '/cancel', {}).catch(() => {});
  }
}
