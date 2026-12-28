import express from 'express';
import { alerte } from './alerte.js';

export default function site({ db, must, log, wrap, auth }) {
  const r = express.Router();
  const fail = (res, error, code = 400) => res.status(code).json({ error });
  const text = (v, max) => { const s = String(v ?? '').trim(); return s && s.length <= max ? s : null; };
  const team = async () => must(await db.from('team_members').select('id,name,role,specialties,bio,photo').order('created_at'));
  r.get('/team', wrap(async (req, res) => res.json(await team())));
  const KEYS = ['histoire', 'adresse', 'telephone', 'email', 'horaires', 'expertises'];
  r.get('/content', wrap(async (req, res) => res.json(Object.fromEntries(must(await db.from('site_content').select('key,value')).map(x => [x.key, x.value])))));
  // Formulaire public : 5 envois par heure et par adresse.
  const hits = new Map();
  setInterval(() => hits.clear(), 3600e3).unref();
  r.post('/contact', wrap(async (req, res) => {
    const n = (hits.get(req.ip) ?? 0) + 1; hits.set(req.ip, n);
    if (n > 5) return fail(res, 'Trop de demandes. Réessayez plus tard.', 429);
    const name = text(req.body.name, 80), contact = text(req.body.contact, 120), message = text(req.body.message, 3000);
    if (!name || !contact || !message) return fail(res, 'Nom, moyen de contact et message obligatoires.');
    must(await db.from('contact_requests').insert({ name, contact, message, wants_meeting: req.body.wants_meeting === 'on' }));
    alerte('📨 Nouvelle demande de contact. Détails sur le site, page « Site public ».');
    res.status(201).json({ ok: true });
  }));
  // Gestion : CEO ou permission manage_platform.
  r.use(auth, wrap(async (req, res, next) => {
    const uid = req.session.uid;
    if (req.pro === false) return fail(res, 'Utilisez votre personnage professionnel.', 403);
    if (must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo) return next();
    const emp = must(await db.from('employees').select('employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    if (emp?.employee_roles.some(x => x.roles.active && x.roles.role_permissions.some(p => p.permission_code === 'manage_platform'))) return next();
    fail(res, 'Accès réservé à la direction.', 403);
  }));
  r.get('/admin', wrap(async (req, res) => res.json({ team: await team(),
    requests: must(await db.from('contact_requests').select('*').eq('handled', false).order('created_at', { ascending: false }).limit(100)) })));
  r.post('/content', wrap(async (req, res) => {
    // Un champ vide masque l'information sur le site.
    const rows = KEYS.map(key => ({ key, value: String(req.body[key] ?? '').trim().slice(0, 3000) }));
    must(await db.from('site_content').upsert(rows, { onConflict: 'key' }));
    await log(req.session.uid, 'contenu_site_modifie', 'site');
    res.json({ ok: true });
  }));
  r.post('/team', wrap(async (req, res) => {
    const name = text(req.body.name, 80), role = text(req.body.role, 80);
    if (!name || !role) return fail(res, 'Nom et fonction obligatoires.');
    const photo = String(req.body.photo ?? '') || null;
    if (photo && (photo.length > 150000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo))) return fail(res, 'Photo refusée.');
    must(await db.from('team_members').insert({ photo, name, role, specialties: text(req.body.specialties, 200), bio: text(req.body.bio, 1000) }));
    await log(req.session.uid, 'equipe_ajout', name);
    res.status(201).json({ ok: true });
  }));
  r.delete('/team/:id', wrap(async (req, res) => {
    must(await db.from('team_members').delete().eq('id', req.params.id));
    await log(req.session.uid, 'equipe_retrait', req.params.id);
    res.json({ ok: true });
  }));
  r.post('/contact/:id/traite', wrap(async (req, res) => {
    must(await db.from('contact_requests').update({ handled: true }).eq('id', req.params.id));
    res.json({ ok: true });
  }));
  return r;
}
