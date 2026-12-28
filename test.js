import express from 'express';
import assert from 'node:assert';
import router from './confidentiel.js';
const rows = { users: { is_ceo: false }, employees: null, confidential_conversations: { id: 'c', owner_id: 'alice' } };
const db = { from: t => { const q = { select: () => q, eq: () => q, single: async () => ({ data: rows[t] }), maybeSingle: async () => ({ data: rows[t] }) }; return q; } };
const app = express();
app.use((req, res, next) => { req.session = { uid: 'bob' }; next(); });
app.use(router({ db, must: x => x.data, log: async () => {}, wrap: f => (a, b, n) => f(a, b, n).catch(n), auth: (a, b, n) => n() }));
const s = app.listen(0, async () => {
  for (const [method, path] of [['GET','/c'], ['POST','/c/messages'], ['POST','/c/status'], ['GET','/c/files/f']]) {
    const r = await fetch(`http://localhost:${s.address().port}${path}`, { method });
    assert.equal(r.status, 404, path);
  }
  console.log('Cloisonnement OK'); s.close();
});
