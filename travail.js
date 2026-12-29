import express from 'express';
import { alerte } from './alerte.js';
import { raw, store, send } from './fichiers.js';

export default function travail({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const fail = (res, error, code = 400) => res.status(code).json({ error });
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const emp = req.pro === false ? null : must(await db.from('employees').select('id,display_name,employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    const perms = new Set(emp?.employee_roles.filter(x => x.roles.active).flatMap(x => x.roles.role_permissions.map(p => p.permission_code)));
    req.me = { uid, ceo, emp, staff: ceo || !!emp, can: p => ceo || perms.has(p) };
    next();
  }));
  r.get('/me', wrap(async (req, res) => {
    const { uid, staff, can } = req.me;
    const c = req.session.cid ? must(await db.from('characters').select('first_name,last_name').eq('id', req.session.cid).eq('user_id', uid).eq('status', 'active').maybeSingle()) : null;
    res.json({ staff, direction: can('manage_employees') || can('manage_roles'), site: can('manage_platform'), client: req.session.level !== 'member', character: c ? `${c.first_name} ${c.last_name}` : null });
  }));
  r.get('/dashboard', wrap(async (req, res) => {
    const { uid, emp, staff } = req.me;
    const chars = must(await db.from('characters').select('id,first_name,last_name').eq('user_id', uid).eq('status', 'active').order('slot'));
    const active = chars.find(c => c.id === req.session.cid);
    const mine = active ? [active.id] : chars.map(c => c.id);
    const cases = must(await db.from('legal_cases').select('id,status,character_id,case_assignments(employee_id)'))
      .filter(c => !['Terminé', 'Archivé'].includes(c.status) && (req.me.ceo || mine.includes(c.character_id) || c.case_assignments.some(a => a.employee_id === emp?.id)));
    const count = async q => { const { count: n, error } = await q; if (error) throw error; return n; };
    const head = t => db.from(t).select('*', { count: 'exact', head: true });
    let rdv = db.from('appointments').select('*,characters!inner(user_id)', { count: 'exact', head: true }).eq('status', 'Confirmé').gte('starts_at', new Date().toISOString().slice(0, 10));
    if (!req.me.can('manage_appointments')) rdv = rdv.eq('characters.user_id', uid);
    const stats = [['Dossiers en cours', cases.length, 'dossiers.html'], ['Rendez-vous à venir', await count(rdv), 'cabinet.html'],
      ['Notifications non lues', await count(head('notifications').eq('user_id', uid).is('read_at', null)), 'notifications.html']];
    if (staff && emp) stats.push(['Mes tâches ouvertes', await count(head('tasks').eq('assignee_id', emp.id).neq('status', 'Terminée')), 'taches.html']);
    res.json({ name: active ? `${active.first_name} ${active.last_name}` : emp?.display_name ?? '', stats, characters: chars.length });
  }));
  r.use('/tasks', (req, res, next) => req.me.staff ? next() : fail(res, 'Réservé au personnel.', 403));
  r.get('/tasks', wrap(async (req, res) => {
    const { emp, can } = req.me, manage = can('manage_tasks');
    let q = db.from('tasks').select('*,employees(display_name),task_comments(body,created_at)').order('created_at', { ascending: false }).limit(200);
    if (!manage) q = q.eq('assignee_id', emp.id);
    res.json({ manage, tasks: must(await q), employees: manage ? must(await db.from('employees').select('id,display_name').eq('active', true)) : [] });
  }));
  r.post('/tasks', wrap(async (req, res) => {
    if (!req.me.can('manage_tasks')) return fail(res, 'Permission manage_tasks requise.', 403);
    const { assignee_id, priority, due_date } = req.body, title = String(req.body.title ?? '').trim();
    if (!title || title.length > 150 || !assignee_id) return fail(res, 'Titre et employé obligatoires.');
    must(await db.from('tasks').insert({ title, assignee_id, priority, due_date: due_date || null, author_id: req.me.uid }));
    await log(req.me.uid, 'tache_creee', title);
    res.status(201).json({ ok: true });
  }));
  r.post('/tasks/:id', wrap(async (req, res) => {
    const { status } = req.body;
    if (!['À faire', 'En cours', 'Terminée'].includes(status)) return fail(res, 'Statut invalide.');
    let q = db.from('tasks').update({ status }).eq('id', req.params.id);
    if (!req.me.can('manage_tasks')) q = q.eq('assignee_id', req.me.emp.id);
    if (!must(await q.select('id')).length) return fail(res, 'Tâche introuvable.', 404);
    res.json({ ok: true });
  }));
  // Agenda du personnel : chacun ne reçoit que ce que ses droits permettent.
  r.get('/agenda', wrap(async (req, res) => {
    const { emp, ceo, can, staff } = req.me;
    if (!staff) return fail(res, 'Réservé au personnel.', 403);
    const events = [], add = (date, type, label, href) => date && events.push({ date: date.slice(0, 16), type, label, href });
    if (can('manage_appointments'))
      for (const a of must(await db.from('appointments').select('starts_at,reason,status,characters(first_name,last_name)').in('status', ['Demandé', 'Confirmé'])))
        add(a.starts_at, 'Rendez-vous', `${a.characters.first_name} ${a.characters.last_name} : ${a.reason} (${a.status.toLowerCase()})`, 'cabinet.html');
    for (const c of must(await db.from('legal_cases').select('reference,title,status,due_date,case_assignments(employee_id)').not('due_date', 'is', null)))
      if (!['Terminé', 'Archivé'].includes(c.status) && (ceo || c.case_assignments.some(a => a.employee_id === emp?.id)))
        add(c.due_date, c.status === 'Audience programmée' ? 'Audience' : 'Échéance', `${c.reference} : ${c.title}`, 'dossiers.html');
    let q = db.from('tasks').select('title,due_date').neq('status', 'Terminée').not('due_date', 'is', null);
    if (!can('manage_tasks')) q = q.eq('assignee_id', emp.id);
    for (const t of must(await q)) add(t.due_date, 'Tâche', t.title, 'taches.html');
    for (const m of must(await db.from('meetings').select('id,title,starts_at'))) { add(m.starts_at, 'Réunion', m.title, 'agenda.html'); events.at(-1).id = m.id; }
    res.json(events.sort((a, b) => a.date.localeCompare(b.date)));
  }));
  r.post('/reunions/:id', wrap(async (req, res) => {
    if (!req.me.staff) return fail(res, 'Réservé au personnel.', 403);
    // Seul l'auteur ou la direction (manage_platform) peut modifier ou supprimer.
    const { remove, title, starts_at } = req.body;
    if (!remove && (!String(title ?? '').trim() || title.length > 150 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(starts_at))) return fail(res, 'Titre et date obligatoires.');
    let q = remove ? db.from('meetings').delete() : db.from('meetings').update({ title: title.trim(), starts_at });
    q = q.eq('id', req.params.id);
    if (!req.me.can('manage_platform')) q = q.eq('author_id', req.me.uid);
    if (!must(await q.select('id')).length) return fail(res, 'Vous ne pouvez pas modifier cette réunion.', 403);
    await log(req.me.uid, remove ? 'reunion_supprimee' : 'reunion_modifiee', req.params.id);
    res.json({ ok: true });
  }));
  r.post('/reunions', wrap(async (req, res) => {
    if (!req.me.staff) return fail(res, 'Réservé au personnel.', 403);
    const title = String(req.body.title ?? '').trim(), at = String(req.body.starts_at ?? '');
    if (!title || title.length > 150 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return fail(res, 'Titre et date obligatoires.');
    must(await db.from('meetings').insert({ title, starts_at: at, author_id: req.me.uid }));
    await log(req.me.uid, 'reunion_creee', title);
    res.status(201).json({ ok: true });
  }));
  r.post('/tasks/:id/comments', wrap(async (req, res) => {
    const body = String(req.body.body ?? '').trim();
    if (!body || body.length > 1000) return fail(res, 'Commentaire vide ou trop long.');
    let q = db.from('tasks').select('id').eq('id', req.params.id);
    if (!req.me.can('manage_tasks')) q = q.eq('assignee_id', req.me.emp.id);
    if (!must(await q.maybeSingle())) return fail(res, 'Tâche introuvable.', 404);
    must(await db.from('task_comments').insert({ task_id: req.params.id, author_id: req.me.uid, body }));
    res.status(201).json({ ok: true });
  }));
  r.post('/clients/:id', wrap(async (req, res) => {
    if (!req.me.can('manage_clients')) return fail(res, 'Permission manage_clients requise.', 403);
    const phone = String(req.body.phone ?? '').trim().slice(0, 30);
    must(await db.from('characters').update({ phone: phone || null }).eq('id', req.params.id));
    await log(req.me.uid, 'client_modifie', req.params.id);
    res.json({ ok: true });
  }));
  // Supervision : chaque bloc n'est envoyé qu'avec la permission correspondante.
  r.get('/supervision', wrap(async (req, res) => {
    const { staff, can } = req.me;
    if (!staff) return fail(res, 'Réservé au personnel.', 403);
    const count = async t => { const { count: n, error } = await t; if (error) throw error; return n; };
    const head = t => db.from(t).select('*', { count: 'exact', head: true });
    const out = { publish: can('manage_announcements'), edit: can('manage_clients'), stats: [], clients: [], journal: [],
      annonces: must(await db.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(20)) };
    if (can('manage_platform'))
      out.stats = [['Comptes', await count(head('users'))], ['Employés actifs', await count(head('employees').eq('active', true))],
        ['Dossiers actifs', await count(head('legal_cases').not('status', 'in', '("Terminé","Archivé")'))],
        ['Dossiers terminés', await count(head('legal_cases').eq('status', 'Terminé'))],
        ['Dossiers en attente', await count(head('legal_cases').eq('status', 'En attente de documents'))]];
    if (can('view_clients'))
      out.clients = must(await db.from('characters').select('id,first_name,last_name,phone,birth_date,legal_cases(reference,status)').eq('status', 'active').order('last_name').limit(500));
    if (can('view_activity_logs'))
      out.journal = must(await db.from('activity_logs').select('action,target,created_at,user_id').order('id', { ascending: false }).limit(200));
    if (out.journal.length) {
      const names = new Map(must(await db.from('employees').select('user_id,display_name')).map(e => [e.user_id, e.display_name]));
      out.journal = out.journal.map(({ user_id, ...x }) => ({ ...x, author: names.get(user_id) ?? `Compte ${String(user_id).slice(0, 8)}` }));
    }
    res.json(out);
  }));
  r.post('/annonces', wrap(async (req, res) => {
    if (!req.me.can('manage_announcements')) return fail(res, 'Permission manage_announcements requise.', 403);
    const title = String(req.body.title ?? '').trim(), body = String(req.body.body ?? '').trim();
    if (!title || title.length > 120 || !body || body.length > 3000) return fail(res, 'Titre et texte obligatoires.');
    must(await db.from('announcements').insert({ title, body, author_id: req.me.uid }));
    await log(req.me.uid, 'annonce_publiee', title);
    res.status(201).json({ ok: true });
  }));
  // Ouverture et fermeture de l'agence, avec annonce Discord facultative.
  r.post('/agence', wrap(async (req, res) => {
    if (!req.me.staff) return fail(res, 'Réservé au personnel.', 403);
    const value = req.body.open === true ? 'ouverte' : 'fermée';
    const before = must(await db.from('site_content').select('value').eq('key', 'agence').maybeSingle());
    if (before?.value === value) return res.json({ ok: true });
    must(await db.from('site_content').upsert({ key: 'agence', value }, { onConflict: 'key' }));
    await log(req.me.uid, `agence_${value}`, 'agence');
    const id = v => /^\d{17,20}$/.test(v ?? '') ? v : null;
    const role = id(process.env.DISCORD_PING_ROLE_ID), user = id(process.env.DISCORD_PING_USER_ID);
    const ping = [role && `<@&${role}>`, user && `<@${user}>`].filter(Boolean).join(' ');
    alerte(`${value === 'ouverte' ? '🟢 **Le cabinet Sutherman est ouvert.**' : '🔴 **Le cabinet Sutherman est fermé.**'} ${ping}`.trim(), 'DISCORD_STATUS_WEBHOOK_URL',
      { parse: [], roles: role ? [role] : [], users: user ? [user] : [] });
    res.json({ ok: true });
  }));
  // Messagerie interne : personnel uniquement, et seulement les membres d'une conversation.
  r.use('/chats', (req, res, next) => req.me.staff ? next() : fail(res, 'Réservé au personnel.', 403));
  const people = async () => {
    const names = new Map(must(await db.from('users').select('id').eq('is_ceo', true)).map(u => [u.id, 'Direction']));
    for (const e of must(await db.from('employees').select('user_id,display_name').eq('active', true))) names.set(e.user_id, e.display_name);
    return names;
  };
  const member = async req => must(await db.from('team_chat_members').select('chat_id').eq('chat_id', req.params.id).eq('user_id', req.me.uid).maybeSingle());
  const body = v => { const s = String(v ?? '').trim(); return s && s.length <= 4000 ? s : null; };
  r.get('/chats', wrap(async (req, res) => {
    const ids = must(await db.from('team_chat_members').select('chat_id').eq('user_id', req.me.uid)).map(x => x.chat_id);
    const chats = ids.length ? must(await db.from('team_chats').select('id,title').in('id', ids).order('updated_at', { ascending: false })) : [];
    res.json({ chats, people: [...await people()].filter(([id]) => id !== req.me.uid).map(([id, name]) => ({ id, name })) });
  }));
  r.get('/chats/:id', wrap(async (req, res) => {
    if (!await member(req)) return fail(res, 'Conversation introuvable.', 404);
    const names = await people();
    const list = must(await db.from('team_messages').select('id,sender_id,body,created_at,file_name').eq('chat_id', req.params.id).order('id', { ascending: false }).limit(200));
    res.json(list.reverse().map(m => ({ ...m, author: names.get(m.sender_id) ?? 'Ancien employé', mine: m.sender_id === req.me.uid })));
  }));
  r.post('/chats', wrap(async (req, res) => {
    const names = await people(), title = body(req.body.title);
    const others = [].concat(req.body.members ?? []).filter(id => names.has(id) && id !== req.me.uid);
    if (!title || title.length > 100 || !others.length) return fail(res, 'Donnez un titre et choisissez au moins un collègue.');
    const chat = must(await db.from('team_chats').insert({ title }).select('id').single());
    must(await db.from('team_chat_members').insert([...new Set([req.me.uid, ...others])].map(user_id => ({ chat_id: chat.id, user_id }))));
    res.status(201).json(chat);
  }));
  r.post('/chats/:id/files', raw, wrap(async (req, res) => {
    if (!await member(req)) return fail(res, 'Conversation introuvable.', 404);
    const file = await store(db, must, req, `equipe/${req.params.id}`);
    if (!file) return fail(res, 'Fichier refusé (PDF, PNG, JPG, DOCX, XLSX, 10 Mo maximum).');
    must(await db.from('team_messages').insert({ chat_id: req.params.id, sender_id: req.me.uid, ...file }));
    res.status(201).json({ ok: true });
  }));
  r.get('/chats/:id/files/:mid', wrap(async (req, res) => {
    if (!await member(req)) return fail(res, 'Conversation introuvable.', 404);
    await send(db, must, res, must(await db.from('team_messages').select('file_path,file_name').eq('id', req.params.mid).eq('chat_id', req.params.id).maybeSingle()));
  }));
  r.post('/chats/:id', wrap(async (req, res) => {
    const text = body(req.body.body);
    if (!text) return fail(res, 'Message vide ou trop long.');
    if (!await member(req)) return fail(res, 'Conversation introuvable.', 404);
    must(await db.from('team_messages').insert({ chat_id: req.params.id, sender_id: req.me.uid, body: text }));
    res.status(201).json({ ok: true });
  }));
  return r;
}
