import express from 'express';
import { alerte } from './alerte.js';
import { raw, store, send } from './fichiers.js';

export default function cabinet({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const fail = (res, error, code = 403) => res.status(code).json({ error });
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const emp = req.pro === false ? null : must(await db.from('employees').select('employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    const perms = new Set(emp?.employee_roles.filter(x => x.roles.active).flatMap(x => x.roles.role_permissions.map(p => p.permission_code)));
    req.me = { uid, agenda: ceo || perms.has('manage_appointments'), inbox: ceo || perms.has('view_clients') };
    next();
  }));
  r.get('/', wrap(async (req, res) => {
    const { uid, agenda, inbox } = req.me;
    const all = must(await db.from('appointments').select('*,characters(user_id,first_name,last_name)').order('starts_at'));
    const characters = must(await db.from('characters').select('id,user_id,first_name,last_name').eq('status', 'active'));
    const writers = inbox ? new Set(must(await db.from('client_messages').select('client_id')).map(m => m.client_id)) : new Set();
    res.json({ agenda, inbox,
      characters: characters.filter(c => c.user_id === uid).map(c => ({ id: c.id, name: `${c.first_name} ${c.last_name}` })),
      clients: [...writers].map(id => ({ id, name: characters.filter(c => c.user_id === id).map(c => `${c.first_name} ${c.last_name}`).join(', ') || 'Client sans personnage' })),
      appointments: all.filter(a => agenda || (a.characters.user_id === uid && (!req.session.cid || a.character_id === req.session.cid))).map(a => ({ id: a.id, starts_at: a.starts_at, reason: a.reason, status: a.status,
        mine: a.characters.user_id === uid, name: `${a.characters.first_name} ${a.characters.last_name}` })) });
  }));
  const date = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v) && !isNaN(Date.parse(v));
  r.post('/appointments', wrap(async (req, res) => {
    const { character_id, starts_at } = req.body, reason = String(req.body.reason ?? '').trim();
    if (!date(starts_at) || !reason || reason.length > 500) return fail(res, 'Date et motif obligatoires.', 400);
    const c = must(await db.from('characters').select('id').eq('id', character_id).eq('user_id', req.me.uid).eq('status', 'active').maybeSingle());
    if (!c) return fail(res, 'Personnage introuvable.', 404);
    must(await db.from('appointments').insert({ character_id: c.id, starts_at, reason }));
    alerte('📅 Nouvelle demande de rendez-vous. Détails sur le site, page « Rendez-vous et messages ».');
    res.status(201).json({ ok: true });
  }));
  r.post('/appointments/:id', wrap(async (req, res) => {
    const a = must(await db.from('appointments').select('id,characters(user_id)').eq('id', req.params.id).maybeSingle());
    const mine = a?.characters.user_id === req.me.uid;
    if (!a || (!mine && !req.me.agenda)) return fail(res, 'Rendez-vous introuvable', 404);
    const { status, starts_at } = req.body;
    // Le client propose une autre date : la demande repasse en attente de confirmation.
    if (mine && status === 'Demandé') {
      if (!date(starts_at)) return fail(res, 'Date invalide.', 400);
      const rows = must(await db.from('appointments').update({ status, starts_at }).eq('id', a.id).in('status', ['Demandé', 'Confirmé']).select('id'));
      if (!rows.length) return fail(res, 'Ce rendez-vous ne peut plus être modifié.', 409);
      await log(req.me.uid, 'rendez_vous_deplace', a.id);
      return res.json({ ok: true });
    }
    if (!(req.me.agenda ? ['Confirmé','Refusé','Annulé'] : ['Annulé']).includes(status)) return fail(res, 'Action refusée.');
    must(await db.from('appointments').update({ status, ...(req.me.agenda && date(starts_at) ? { starts_at } : {}) }).eq('id', a.id));
    await log(req.me.uid, 'rendez_vous_modifie', `${a.id} ${status}`);
    res.json({ ok: true });
  }));
  // Un client n'accède qu'à son propre fil, quel que soit l'identifiant demandé.
  const thread = req => (req.me.inbox && req.query.client) || req.me.uid;
  r.get('/messages', wrap(async (req, res) => {
    const rows = must(await db.from('client_messages').select('id,sender_id,body,created_at,file_name').eq('client_id', thread(req)).order('created_at'));
    res.json(rows.map(({ sender_id, ...m }) => ({ ...m, mine: sender_id === req.me.uid })));
  }));
  r.post('/messages/files', raw, wrap(async (req, res) => {
    const file = await store(db, must, req, 'clients');
    if (!file) return fail(res, 'Fichier refusé (PDF, PNG, JPG, DOCX, XLSX, 10 Mo maximum).', 400);
    must(await db.from('client_messages').insert({ client_id: thread(req), sender_id: req.me.uid, ...file }));
    res.status(201).json({ ok: true });
  }));
  r.get('/messages/:id/file', wrap(async (req, res) =>
    send(db, must, res, must(await db.from('client_messages').select('file_path,file_name').eq('id', req.params.id).eq('client_id', thread(req)).maybeSingle()))));
  r.post('/messages', wrap(async (req, res) => {
    const body = String(req.body.body ?? '').trim();
    if (!body || body.length > 5000) return fail(res, 'Message vide ou trop long.', 400);
    must(await db.from('client_messages').insert({ client_id: thread(req), sender_id: req.me.uid, body }));
    res.status(201).json({ ok: true });
  }));
  return r;
}
