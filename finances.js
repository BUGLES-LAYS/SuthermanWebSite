import express from 'express';
import { raw, store, send } from './fichiers.js';

export default function finances({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const fail = (res, error, code = 400) => res.status(code).json({ error });
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const emp = req.pro === false ? null : must(await db.from('employees').select('employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    req.me = { uid, manage: ceo || !!emp?.employee_roles.some(x => x.roles.active && x.roles.role_permissions.some(p => p.permission_code === 'manage_finances')) };
    next();
  }));
  r.get('/', wrap(async (req, res) => {
    const { uid, manage } = req.me;
    let q = db.from('invoices').select('*,characters!inner(user_id,first_name,last_name),invoice_items(label,amount_cents),payments(amount_cents,paid_on,method,reference)').order('number', { ascending: false });
    if (!manage) q = q.eq('characters.user_id', uid).neq('status', 'Brouillon');
    if (!manage && req.session.cid) q = q.eq('character_id', req.session.cid);
    const out = { manage, invoices: must(await q) };
    if (manage) Object.assign(out, { summary: must(await db.rpc('finance_summary')),
      characters: must(await db.from('characters').select('id,first_name,last_name').eq('status', 'active').order('last_name')),
      cases: must(await db.from('legal_cases').select('id,reference,character_id')),
      expenses: must(await db.from('expenses').select('*').order('spent_on', { ascending: false }).limit(50)) });
    res.json(out);
  }));
  // Tout ce qui suit est réservé à la permission manage_finances.
  r.use((req, res, next) => req.me.manage ? next() : fail(res, 'Accès réservé aux finances.', 403));
  const cents = v => { const n = Math.round(Number(String(v ?? '').replace(',', '.')) * 100); return Number.isSafeInteger(n) && n >= 0 && n <= 1e12 ? n : null; };
  const text = v => { const s = String(v ?? '').trim(); return s && s.length <= 500 ? s : null; };
  const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : null;
  const save = (path, action, build) => r.post(path, wrap(async (req, res) => {
    const [table, row] = await build(req);
    if (!row) return fail(res, 'Vérifiez les champs et les montants.');
    const { data, error } = await db.from(table).insert({ ...row, author_id: req.me.uid }).select('id').single();
    if (error?.code === '23514') return fail(res, 'Refusé : la facture doit être en attente et le montant ne pas dépasser le reste dû.', 409);
    must({ data, error });
    await log(req.me.uid, action, data.id);
    res.status(201).json({ ok: true, id: data.id });
  }));
  // Une ligne par prestation : « Description | montant ». Les honoraires sont leur somme.
  r.post('/invoices', wrap(async (req, res) => {
    const b = req.body, extra = cents(b.extra || 0), label = text(b.label), due = date(b.due_on);
    const items = String(b.lines ?? '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const cut = l.lastIndexOf('|');
      return { label: cut > 0 ? text(l.slice(0, cut)) : null, amount_cents: cents(l.slice(cut + 1).replace(/[\s$]/g, '')) };
    });
    const fees = items.reduce((n, i) => n + (i.amount_cents ?? 0), 0);
    const c = b.case_id ? must(await db.from('legal_cases').select('id').eq('id', b.case_id).eq('character_id', b.character_id).maybeSingle()) : null;
    if (!items.length || items.length > 30 || items.some(i => !i.label || !i.amount_cents) || extra === null || !label || !due || !b.character_id || (b.case_id && !c))
      return fail(res, 'Vérifiez les champs. Une ligne par prestation : Description | montant.');
    const inv = must(await db.from('invoices').insert({ character_id: b.character_id, case_id: c?.id ?? null, label, fees_cents: fees, extra_cents: extra, due_on: due, author_id: req.me.uid }).select('id').single());
    const { error } = await db.from('invoice_items').insert(items.map(i => ({ ...i, invoice_id: inv.id })));
    if (error) { must(await db.from('invoices').delete().eq('id', inv.id)); throw error; }
    await log(req.me.uid, 'facture_creee', inv.id);
    res.status(201).json({ ok: true });
  }));
  r.post('/expenses/:id/file', raw, wrap(async (req, res) => {
    const file = await store(db, must, req, 'depenses');
    if (!file) return fail(res, 'Justificatif refusé (PDF, PNG, JPG, DOCX, XLSX, 10 Mo maximum).');
    const rows = must(await db.from('expenses').update({ file_path: file.file_path, file_name: file.file_name }).eq('id', req.params.id).select('id'));
    if (!rows.length) return fail(res, 'Dépense introuvable.', 404);
    res.status(201).json({ ok: true });
  }));
  r.get('/expenses/:id/file', wrap(async (req, res) =>
    send(db, must, res, must(await db.from('expenses').select('file_path,file_name').eq('id', req.params.id).maybeSingle()))));
  save('/payments', 'paiement_enregistre', ({ body: b }) => {
    const amount = cents(b.amount), method = text(b.method);
    return ['payments', amount && method && b.invoice_id ? { invoice_id: b.invoice_id, amount_cents: amount, method, reference: text(b.reference) } : null];
  });
  save('/expenses', 'depense_ajoutee', ({ body: b }) => {
    const amount = cents(b.amount), category = text(b.category), label = text(b.label), spent = date(b.spent_on);
    return ['expenses', amount && category && label && spent ? { category, label, amount_cents: amount, spent_on: spent } : null];
  });
  r.post('/invoices/:id/status', wrap(async (req, res) => {
    const { status } = req.body, from = status === 'En attente' ? ['Brouillon'] : status === 'Annulée' ? ['Brouillon', 'En attente'] : null;
    if (!from) return fail(res, 'Statut invalide.');
    const rows = must(await db.from('invoices').update({ status }).eq('id', req.params.id).in('status', from).select('id'));
    if (!rows.length) return fail(res, 'Changement impossible pour cette facture.', 409);
    await log(req.me.uid, 'facture_statut', `${req.params.id} ${status}`);
    res.json({ ok: true });
  }));
  return r;
}
