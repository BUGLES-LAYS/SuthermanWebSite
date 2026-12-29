import express from 'express';
import { raw, store, send } from './fichiers.js';

export default function espaces({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const fail = (res, error, code = 403) => res.status(code).json({ error });
  const nom = v => { const s = String(v ?? '').trim(); return s && s.length <= 80 ? s : null; };
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const emp = req.pro === false ? null : must(await db.from('employees').select('employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    const can = p => ceo || !!emp?.employee_roles.some(x => x.roles.active && x.roles.role_permissions.some(y => y.permission_code === p));
    req.me = { uid, gerer: can('manage_clients'), factures: can('manage_finances') };
    next();
  }));
  const SEL = 'id,name,closed,space_members(character_id,characters(user_id,first_name,last_name)),space_invoices(id,name,paid,created_at)';
  const membre = (me, s) => s.space_members.some(m => m.characters.user_id === me.uid);
  // Un membre ne voit que ses espaces ouverts ; le personnel autorisé les voit tous.
  const visible = (me, s) => me.gerer || me.factures || (!s.closed && membre(me, s));
  r.get('/', wrap(async (req, res) => {
    const { gerer, factures } = req.me;
    const all = must(await db.from('client_spaces').select(SEL).order('name'));
    res.json({ gerer, factures,
      spaces: all.filter(s => visible(req.me, s)).map(s => ({ id: s.id, name: s.name, closed: s.closed, invoices: s.space_invoices,
        members: s.space_members.map(m => ({ id: m.character_id, name: `${m.characters.first_name} ${m.characters.last_name}` })) })),
      characters: gerer ? must(await db.from('characters').select('id,first_name,last_name').eq('status', 'active').order('last_name')) : [] });
  }));
  const gerer = (req, res, next) => req.me.gerer ? next() : fail(res, 'Permission manage_clients requise.');
  const facturer = (req, res, next) => req.me.factures ? next() : fail(res, 'Permission manage_finances requise.');
  r.post('/', gerer, wrap(async (req, res) => {
    const name = nom(req.body.name);
    if (!name) return fail(res, 'Nom obligatoire (80 caractères maximum).', 400);
    must(await db.from('client_spaces').insert({ name }));
    await log(req.me.uid, 'espace_cree', name);
    res.status(201).json({ ok: true });
  }));
  r.post('/:id', gerer, wrap(async (req, res) => {
    const patch = typeof req.body.closed === 'boolean' ? { closed: req.body.closed } : nom(req.body.name) ? { name: nom(req.body.name) } : null;
    if (!patch) return fail(res, 'Modification invalide.', 400);
    must(await db.from('client_spaces').update(patch).eq('id', req.params.id));
    await log(req.me.uid, 'espace_modifie', req.params.id);
    res.json({ ok: true });
  }));
  r.post('/:id/membres', gerer, wrap(async (req, res) => {
    if (!req.body.character_id) return fail(res, 'Choisissez une personne.', 400);
    must(await db.from('space_members').upsert({ space_id: req.params.id, character_id: req.body.character_id }, { onConflict: 'space_id,character_id', ignoreDuplicates: true }));
    await log(req.me.uid, 'espace_membre_ajoute', req.params.id);
    res.json({ ok: true });
  }));
  r.delete('/:id/membres/:cid', gerer, wrap(async (req, res) => {
    must(await db.from('space_members').delete().eq('space_id', req.params.id).eq('character_id', req.params.cid));
    await log(req.me.uid, 'espace_membre_retire', req.params.id);
    res.json({ ok: true });
  }));
  r.post('/:id/factures', facturer, raw, wrap(async (req, res) => {
    const name = nom(req.query.titre);
    if (!name || !/\.pdf$/i.test(String(req.query.name ?? ''))) return fail(res, 'Un nom et un fichier PDF sont obligatoires.', 400);
    const file = await store(db, must, req, 'factures');
    if (!file) return fail(res, 'PDF refusé (10 Mo maximum).', 400);
    must(await db.from('space_invoices').insert({ space_id: req.params.id, name, file_path: file.file_path, file_name: file.file_name }));
    const s = must(await db.from('client_spaces').select(SEL).eq('id', req.params.id).single());
    const users = [...new Set(s.space_members.map(m => m.characters.user_id))];
    if (users.length && !s.closed) must(await db.from('notifications').insert(users.map(user_id => ({ user_id, label: `Nouvelle facture : ${name}`, link: '/espaces.html' }))));
    await log(req.me.uid, 'facture_pdf_ajoutee', name);
    res.status(201).json({ ok: true });
  }));
  r.post('/factures/:id', facturer, wrap(async (req, res) => {
    must(await db.from('space_invoices').update({ paid: req.body.paid === true }).eq('id', req.params.id));
    await log(req.me.uid, 'facture_pdf_statut', `${req.params.id} ${req.body.paid === true ? 'payée' : 'impayée'}`);
    res.json({ ok: true });
  }));
  r.delete('/factures/:id', facturer, wrap(async (req, res) => {
    const rows = must(await db.from('space_invoices').delete().eq('id', req.params.id).select('file_path'));
    if (rows.length) must(await db.storage.from('pieces').remove(rows.map(x => x.file_path)));
    await log(req.me.uid, 'facture_pdf_supprimee', req.params.id);
    res.json({ ok: true });
  }));
  r.get('/factures/:id/fichier', wrap(async (req, res) => {
    const f = must(await db.from('space_invoices').select('space_id,file_path,file_name').eq('id', req.params.id).maybeSingle());
    const s = f && must(await db.from('client_spaces').select(SEL).eq('id', f.space_id).single());
    if (!s || !visible(req.me, s)) return fail(res, 'Facture introuvable.', 404);
    await send(db, must, res, f);
  }));
  return r;
}
