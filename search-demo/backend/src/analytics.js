import { readFileSync } from 'node:fs';

const { template } = JSON.parse(readFileSync(new URL('../analytics-template.json', import.meta.url), 'utf8'));

function documentFor(event, timestamp) {
  const { eventType, payload } = event ?? {};
  const { search, session, document, page } = payload ?? {};
  if (!['search', 'click'].includes(eventType) ||
      typeof search?.query !== 'string' || !search.query.trim() ||
      typeof search.search_type !== 'string' ||
      (session?.id != null && typeof session.id !== 'string')) {
    throw new TypeError('Invalid analytics event');
  }
  const doc = {
    '@timestamp': timestamp, event_type: eventType, session_id: session?.id ?? null,
    search: { query: search.query, search_type: search.search_type },
  };
  if (eventType === 'search') {
    const count = search.results?.total_results ?? 0;
    if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('Invalid count');
    doc.search.total_results = count;
  } else {
    if (typeof document?.id !== 'string' || typeof document.index !== 'string' ||
        !Number.isSafeInteger(page?.current) || page.current < 1) throw new TypeError('Invalid click');
    doc.document = { id: document.id, index: document.index };
    doc.click_rank = page.current;
  }
  return doc;
}

export function analyticsHandler(client, apm, preconfigured = false, now = () => new Date()) {
  let current;
  async function prepare(index) {
    if (await client.indices.exists({ index })) return;
    try {
      await client.indices.create({ index, ...template });
    } catch (err) {
      if (err.meta?.body?.error?.type !== 'resource_already_exists_exception') throw err;
    }
  }

  return async (req, res) => {
    const timestamp = now().toISOString();
    const index = 'rws-search-events-' + timestamp.slice(0, 7);
    const events = req.body?.events ?? [req.body];
    let docs;
    try {
      if (!Array.isArray(events) || !events.length || events.length > 3) throw new TypeError();
      docs = events.map(event => documentFor(event, timestamp));
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid analytics batch' });
    }

    const span = apm.startSpan('analytics:bulk', 'elasticsearch');
    try {
      // Share the first check across concurrent requests. Template mode skips it.
      if (!preconfigured) {
        if (current?.index !== index) current = { index, ready: prepare(index) };
        await current.ready;
      }
      const result = await client.bulk({
        operations: docs.flatMap(doc => [{ create: { _index: index } }, doc]),
      });
      const saved = result.items.filter(item => item.create?.status === 201).length;
      if (result.errors || saved !== docs.length) {
        // Replaying an entire partial batch would double-count successful events.
        apm.captureError(new Error(`Analytics partial write: ${saved}/${docs.length}`));
        return res.status(502).json({ ok: false, saved, failed: docs.length - saved });
      }
      return res.json({ ok: true, saved });
    } catch (error) {
      if (current?.index === index) current = undefined;
      apm.captureError(new Error(`Analytics request failed (HTTP ${error.statusCode ?? 'unknown'})`));
      return res.status(503).json({ ok: false, error: 'Analytics unavailable' });
    } finally {
      span?.end();
    }
  };
}
