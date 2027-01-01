// The only code that runs on the server: it counts people. Everything else is a file, which Cloudflare sends by itself.
// The browser knows whether it was counted before (src/core/visitors.js) and says only what to add, so no ID or
// address is stored: one row a day, four numbers. To read them: server/visitors.sql

const TABLE = `CREATE TABLE IF NOT EXISTS days (
  day TEXT PRIMARY KEY,
  opened INTEGER NOT NULL DEFAULT 0, opened_first INTEGER NOT NULL DEFAULT 0,
  entered INTEGER NOT NULL DEFAULT 0, entered_first INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID`;

const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;

const say = (status) => new Response(null, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/count') return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return say(405);
    if (request.headers.get('origin') !== url.origin || ROBOT.test(request.headers.get('user-agent') || 'bot')) return say(403);
    if (!env.DB) return say(503); // a preview of a branch: nobody to count

    const what = url.searchParams.get('what');
    if (what !== 'opened' && what !== 'entered') return say(400);
    const first = url.searchParams.get('first') === '1' ? 1 : 0;
    const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // India's
    try {
      await env.DB.batch([
        env.DB.prepare(TABLE),
        env.DB.prepare(`INSERT INTO days (day, ${what}, ${what}_first) VALUES (?1, 1, ?2)
          ON CONFLICT (day) DO UPDATE SET ${what} = ${what} + 1, ${what}_first = ${what}_first + ?2`).bind(day, first),
      ]);
    } catch (err) {
      console.error(err);
      return say(503);
    }
    return say(204);
  },
};
