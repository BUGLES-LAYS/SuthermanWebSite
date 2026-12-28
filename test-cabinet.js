import express from 'express';
import assert from 'node:assert';
import router from './cabinet.js';
const seen = [], rows = { users: { is_ceo: false }, employees: null, client_messages: [], appointments: { id: 'a', characters: { user_id: 'alice' } } };
const db = { from: t => { const q = { select: () => q, order: () => q, eq: (k, v) => (seen.push(v), q), single: async () => ({ data: rows[t] }), maybeSingle: async () => ({ data: rows[t] }), then: f => f({ data: rows[t] }) }; return q; } };
const app = express(); app.use(express.json());
app.use((req, res, next) => { req.session = { uid: 'bob' }; next(); });
app.use(router({ db, must: x => x.data, log: async () => {}, wrap: f => (a, b, n) => f(a, b, n).catch(n), auth: (a, b, n) => n() }));
const s = app.listen(0, async () => {
  const url = `http://localhost:${s.address().port}`;
  await fetch(`${url}/messages?client=alice`);
  assert(!seen.includes('alice'), 'fil d’un autre client lisible');
  assert.equal((await fetch(`${url}/appointments/a`, { method: 'POST' })).status, 404);
  console.log('Cabinet OK'); s.close();
});
