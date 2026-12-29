import express from 'express';

export default function direction({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const SEL = 'id,user_id,display_name,active,employee_roles(role_id,roles(level,active,role_permissions(permission_code)))';
  const fail = (res, error, code = 403) => res.status(code).json({ error });
  // Droits relus en base à chaque requête : un changement s'applique immédiatement.
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const me = req.pro === false || ceo ? null : must(await db.from('employees').select(SEL).eq('user_id', uid).eq('active', true).maybeSingle());
    const roles = me?.employee_roles.map(x => x.roles).filter(x => x.active) ?? [];
    req.me = { uid, ceo, level: ceo ? Infinity : Math.max(-1, ...roles.map(x => x.level)),
      perms: new Set(roles.flatMap(x => x.role_permissions.map(p => p.permission_code))) };
    req.can = p => ceo || req.me.perms.has(p);
    if (!req.can('manage_employees') && !req.can('manage_roles')) return fail(res, 'Accès réservé à la direction.');
    next();
  }));
  // Un non-CEO n'agit que sur ce qui est sous son niveau et dans ses propres permissions.
  const under = (me, level, perms) => me.ceo || (level < me.level && perms.every(p => me.perms.has(p)));
  const permsOf = role => role.role_permissions.map(p => p.permission_code);
  const getRole = async id => must(await db.from('roles').select('*,role_permissions(permission_code)').eq('id', id).maybeSingle());

  r.get('/', wrap(async (req, res) => {
    res.json({
      permissions: must(await db.from('permissions').select('code')).map(p => p.code),
      roles: must(await db.from('roles').select('*,role_permissions(permission_code)').order('level', { ascending: false })),
      employees: must(await db.from('employees').select(SEL + ',users(discord_id)').order('display_name')).map(e => ({ ...e, discord_id: e.users.discord_id })) });
  }));
  const saveRole = wrap(async (req, res) => {
    if (!req.can('manage_roles')) return fail(res, 'Permission manage_roles requise.');
    const b = req.body, name = String(b.name ?? '').trim(), level = Number(b.level), perms = b.permissions;
    if (!name || name.length > 60 || !Number.isInteger(level) || level < 0 || level > 100 || !Array.isArray(perms))
      return fail(res, 'Nom et niveau (0 à 100) obligatoires.', 400);
    const old = req.params.id ? await getRole(req.params.id) : null;
    if (req.params.id && !old) return fail(res, 'Grade introuvable.', 404);
    if (!under(req.me, level, perms) || (old && !under(req.me, old.level, permsOf(old)))) return fail(res, 'Ce grade dépasse vos droits.');
    const row = { name, level, description: String(b.description ?? '').slice(0, 200), active: b.active !== false };
    const role = must(await (old ? db.from('roles').update(row).eq('id', old.id) : db.from('roles').insert(row)).select().single());
    must(await db.from('role_permissions').delete().eq('role_id', role.id));
    if (perms.length) must(await db.from('role_permissions').insert(perms.map(p => ({ role_id: role.id, permission_code: p }))));
    await log(req.me.uid, 'grade_enregistre', `${role.id} ${perms.join(',')}`);
    res.json({ ok: true });
  });
  r.post('/roles', saveRole); r.post('/roles/:id', saveRole);

  // Fiche d'un employé : dossiers, tâches ouvertes et activité récente.
  r.get('/employees/:id', wrap(async (req, res) => {
    if (!req.can('manage_employees')) return fail(res, 'Permission manage_employees requise.');
    const e = must(await db.from('employees').select('id,user_id,display_name').eq('id', req.params.id).maybeSingle());
    if (!e) return fail(res, 'Employé introuvable.', 404);
    const cases = must(await db.from('legal_cases').select('id,reference,title,status,case_assignments(employee_id)').order('created_at', { ascending: false }));
    const mine = c => c.case_assignments.some(a => a.employee_id === e.id);
    res.json({ name: e.display_name,
      cases: cases.filter(mine).map(c => `${c.reference}, ${c.title} (${c.status})`),
      others: cases.filter(c => !mine(c) && !['Terminé', 'Archivé'].includes(c.status)).map(c => ({ id: c.id, label: `${c.reference}, ${c.title}` })),
      tasks: must(await db.from('tasks').select('title,status').eq('assignee_id', e.id).neq('status', 'Terminée')),
      activity: req.can('view_activity_logs') ? must(await db.from('activity_logs').select('action,created_at').eq('user_id', e.user_id).order('id', { ascending: false }).limit(15)) : [] });
  }));
  r.post('/employees/:id/cases', wrap(async (req, res) => {
    // Affecter un dossier donne accès à son contenu : réservé à qui a les deux permissions.
    if (!req.can('manage_employees') || !req.can('edit_cases')) return fail(res, 'Permissions manage_employees et edit_cases requises.');
    const e = must(await db.from('employees').select('id,user_id').eq('id', req.params.id).eq('active', true).maybeSingle());
    if (!e || !req.body.case_id) return fail(res, 'Employé actif et dossier obligatoires.', 400);
    if (!req.me.ceo) {
      const me = must(await db.from('employees').select('id').eq('user_id', req.me.uid).maybeSingle());
      const own = must(await db.from('case_assignments').select('case_id').eq('case_id', req.body.case_id).eq('employee_id', me.id).maybeSingle());
      if (!own || e.user_id === req.me.uid) return fail(res, 'Vous ne pouvez affecter que vos propres dossiers, à un collègue.');
    }
    must(await db.from('case_assignments').upsert({ case_id: req.body.case_id, employee_id: e.id }, { onConflict: 'case_id,employee_id', ignoreDuplicates: true }));
    await log(req.me.uid, 'dossier_affecte', `${req.body.case_id} ${e.id}`);
    res.json({ ok: true });
  }));
  // La direction autorise un employé à choisir un autre personnage professionnel.
  r.post('/employees/:id/personnage', wrap(async (req, res) => {
    if (!req.can('manage_employees')) return fail(res, 'Permission manage_employees requise.');
    const e = must(await db.from('employees').select('user_id').eq('id', req.params.id).maybeSingle());
    if (!e) return fail(res, 'Employé introuvable.', 404);
    // Personne ne contourne la règle « une seule fois » sur son propre compte.
    if (!req.me.ceo && e.user_id === req.me.uid) return fail(res, 'Demandez à la direction.');
    must(await db.from('users').update({ work_character_id: null }).eq('id', e.user_id));
    await log(req.me.uid, 'personnage_pro_reinitialise', req.params.id);
    res.json({ ok: true });
  }));
  r.post('/employees', wrap(async (req, res) => {
    if (!req.can('manage_employees')) return fail(res, 'Permission manage_employees requise.');
    const { discord_id, role_id } = req.body, name = String(req.body.display_name ?? '').trim();
    if (!/^\d{17,20}$/.test(discord_id) || !name || name.length > 80) return fail(res, 'Identifiant Discord (17 à 20 chiffres) et nom obligatoires.', 400);
    const role = await getRole(role_id);
    if (!role || !under(req.me, role.level, permsOf(role))) return fail(res, 'Vous ne pouvez pas attribuer ce grade.');
    must(await db.from('users').upsert({ discord_id }, { onConflict: 'discord_id', ignoreDuplicates: true }));
    const user = must(await db.from('users').select('id,is_ceo').eq('discord_id', discord_id).single());
    const old = must(await db.from('employees').select(SEL).eq('user_id', user.id).maybeSingle());
    const higher = old && !old.employee_roles.every(x => under(req.me, x.roles.level, permsOf(x.roles)));
    if (user.is_ceo || user.id === req.me.uid || higher) return fail(res, 'Vous ne pouvez pas modifier ce compte.');
    const emp = must(await db.from('employees').upsert({ user_id: user.id, display_name: name, active: req.body.active !== false }, { onConflict: 'user_id' }).select().single());
    must(await db.from('employee_roles').delete().eq('employee_id', emp.id));
    must(await db.from('employee_roles').insert({ employee_id: emp.id, role_id }));
    await log(req.me.uid, 'employe_enregistre', `${emp.id} grade ${role_id} actif ${emp.active}`);
    res.json({ ok: true });
  }));
  return r;
}
