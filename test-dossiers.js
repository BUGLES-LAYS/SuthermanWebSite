import express from 'express';
import assert from 'node:assert';
import router from './dossiers.js';
let uid = 'alice';
const rows = { users: { is_ceo: false }, employees: null, case_history: [], case_documents: { name: 'x', path: 'p', visible: false }, case_notes: [{ body: 'SECRET' }],
  legal_cases: { id: 'c', characters: { user_id: 'alice' }, case_assignments: [] } };
const db = { from: t => { const q = { select: () => q, eq: () => q, order: () => q, single: async () => ({ data: rows[t] }), maybeSingle: async () => ({ data: rows[t] }), then: f => f({ data: t === 'case_documents' ? [{ ...rows[t], name: 'SECRET-DOC' }] : rows[t] }) }; return q; } };
const app = express(); app.use(express.json());
app.use((req, res, next) => { req.session = { uid }; next(); });
app.use(router({ db, must: x => x.data, log: async () => {}, wrap: f => (a, b, n) => f(a, b, n).catch(n), auth: (a, b, n) => n() }));
const s = app.listen(0, async () => {
  const call = (path, method = 'GET') => fetch(`http://localhost:${s.address().port}${path}`, { method });
  const mine = await call('/c');
  assert.equal(mine.status, 200);
  assert(!(await mine.text()).includes('SECRET'), 'note interne exposée au client');
  assert.equal((await call('/c/documents/d')).status, 404, 'document interne exposé');
  uid = 'bob';
  assert.equal((await call('/c')).status, 404);
  console.log('Dossiers OK'); s.close();
});
