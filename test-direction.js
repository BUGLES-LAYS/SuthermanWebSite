import express from 'express';
import assert from 'node:assert';
import router from './direction.js';
const me = { employee_roles: [{ roles: { level: 50, active: true, role_permissions: [{ permission_code: 'manage_roles' }] } }] };
const rows = { users: { is_ceo: false }, employees: me };
const db = { from: t => { const q = { select: () => q, eq: () => q, single: async () => ({ data: rows[t] }), maybeSingle: async () => ({ data: rows[t] }) }; return q; } };
const app = express(); app.use(express.json());
app.use((req, res, next) => { req.session = { uid: 'bob' }; next(); });
app.use(router({ db, must: x => x.data, log: async () => {}, wrap: f => (a, b, n) => f(a, b, n).catch(n), auth: (a, b, n) => n() }));
const s = app.listen(0, async () => {
  const post = async (path, body) => (await fetch(`http://localhost:${s.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status;
  assert.equal(await post('/roles', { name: 'x', level: 90, permissions: [] }), 403);
  assert.equal(await post('/roles', { name: 'x', level: 10, permissions: ['manage_finances'] }), 403);
  assert.equal(await post('/employees', {}), 403);
  console.log('Droits direction OK'); s.close();
});
