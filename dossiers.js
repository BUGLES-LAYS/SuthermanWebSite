import express from 'express';
import { randomUUID } from 'node:crypto';

const STATUS = ['Nouveau','En cours d\'examen','En attente de documents','En traitement','Audience programmée','Terminé','Archivé'];
const CATEGORIES = ['Pièce d’identité', 'Preuve', 'Contrat', 'Procédure', 'Correspondance', 'Autre'];
const PRIORITY = ['Basse','Normale','Haute','Urgente'];
const SEL = '*,characters(user_id,first_name,last_name),case_assignments(employee_id,is_lead,employees(display_name))';

export default function dossiers({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const fail = (res, error, code = 403) => res.status(code).json({ error });
  r.use(wrap(async (req, res, next) => {
    const uid = req.session.uid;
    const ceo = req.pro !== false && must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo;
    const emp = req.pro === false ? null : must(await db.from('employees').select('id,employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    const perms = new Set(emp?.employee_roles.filter(x => x.roles.active).flatMap(x => x.roles.role_permissions.map(p => p.permission_code)));
    req.me = { uid, ceo, emp: emp?.id, can: p => ceo || perms.has(p) };
    next();
  }));
  // Personnel : CEO ou employé actif affecté au dossier. Client : son propre personnage.
  const staff = (me, c) => me.ceo || c.case_assignments.some(a => a.employee_id === me.emp);
  const owner = (me, c) => c.characters.user_id === me.uid;
  const view = c => ({ id: c.id, reference: c.reference, title: c.title, description: c.description, domain: c.domain, status: c.status, due_date: c.due_date, created_at: c.created_at,
    client: `${c.characters.first_name} ${c.characters.last_name}`, lead: c.case_assignments.find(a => a.is_lead)?.employees.display_name ?? 'Non attribué' });
  const history = async (id, label) => must(await db.from('case_history').insert({ case_id: id, label }));
  const load = wrap(async (req, res, next) => {
    const c = must(await db.from('legal_cases').select(SEL).eq('id', req.params.id).maybeSingle());
    if (!c || (!staff(req.me, c) && !owner(req.me, c))) return fail(res, 'Dossier introuvable', 404);
    req.dossier = c; next();
  });

  r.get('/', wrap(async (req, res) => {
    const all = must(await db.from('legal_cases').select(SEL).order('created_at', { ascending: false }));
    const create = req.me.can('create_cases');
    res.json({ create, statuses: STATUS, priorities: PRIORITY,
      cases: all.filter(c => staff(req.me, c) || (owner(req.me, c) && (!req.session.cid || c.character_id === req.session.cid))).map(view),
      characters: create ? must(await db.from('characters').select('id,first_name,last_name').eq('status', 'active').order('last_name')) : [],
      employees: create || req.me.can('edit_cases') ? must(await db.from('employees').select('id,display_name').eq('active', true)) : [] });
  }));
  r.post('/', wrap(async (req, res) => {
    if (!req.me.can('create_cases')) return fail(res, 'Permission de créer des dossiers requise.');
    const b = req.body, title = String(b.title ?? '').trim(), domain = String(b.domain ?? '').trim();
    if (!title || title.length > 150 || !domain || !b.character_id || !b.lead_id || !PRIORITY.includes(b.priority))
      return fail(res, 'Complétez les champs obligatoires.', 400);
    const lead = must(await db.from('employees').select('id').eq('id', b.lead_id).eq('active', true).maybeSingle());
    if (!lead) return fail(res, 'Responsable introuvable.', 400);
    const c = must(await db.from('legal_cases').insert({ title, domain, description: String(b.description ?? '').slice(0, 5000), character_id: b.character_id, priority: b.priority, due_date: b.due_date || null }).select().single());
    must(await db.from('case_assignments').insert({ case_id: c.id, employee_id: lead.id, is_lead: true }));
    if (req.me.emp && req.me.emp !== lead.id) must(await db.from('case_assignments').insert({ case_id: c.id, employee_id: req.me.emp }));
    await history(c.id, 'Dossier ouvert');
    await log(req.me.uid, 'dossier_cree', c.id);
    res.status(201).json({ id: c.id });
  }));
  r.get('/:id', load, wrap(async (req, res) => {
    const c = req.dossier, internal = staff(req.me, c);
    const out = { ...view(c), staff: internal, edit: internal && req.me.can('edit_cases'),
      history: must(await db.from('case_history').select('label,created_at').eq('case_id', c.id).order('id')) };
    if (internal) Object.assign(out, { priority: c.priority, team: c.case_assignments.map(a => a.employees.display_name),
      notes: must(await db.from('case_notes').select('body,created_at').eq('case_id', c.id).order('created_at')) });
    const docs = must(await db.from('case_documents').select('id,name,visible,created_at,category').eq('case_id', c.id).order('created_at'));
    // Le personnel a besoin de view_documents ; le client voit les fichiers partagés de son dossier.
    const reads = internal && req.me.can('view_documents');
    out.documents = docs.filter(d => reads || (owner(req.me, c) && d.visible));
    out.remove = internal && req.me.can('delete_cases');
    out.upload = !internal || req.me.can('manage_documents');
    res.json(out);
  }));
  r.post('/:id', load, wrap(async (req, res) => {
    const c = req.dossier, { status, priority, due_date, collaborator_id } = req.body;
    if (!staff(req.me, c) || !req.me.can('edit_cases')) return fail(res, 'Modification refusée.');
    if (!STATUS.includes(status) || !PRIORITY.includes(priority)) return fail(res, 'Statut ou priorité invalide.', 400);
    must(await db.from('legal_cases').update({ status, priority, due_date: due_date || null }).eq('id', c.id));
    if (status !== c.status) await history(c.id, `Statut : ${status}`);
    if (collaborator_id) must(await db.from('case_assignments').upsert({ case_id: c.id, employee_id: collaborator_id }, { onConflict: 'case_id,employee_id', ignoreDuplicates: true }));
    await log(req.me.uid, 'dossier_modifie', c.id);
    res.json({ ok: true });
  }));
  r.post('/:id/notes', load, wrap(async (req, res) => {
    const body = String(req.body.body ?? '').trim();
    if (!staff(req.me, req.dossier)) return fail(res, 'Action refusée.');
    if (!body || body.length > 5000) return fail(res, 'Note vide ou trop longue.', 400);
    must(await db.from('case_notes').insert({ case_id: req.dossier.id, author_id: req.me.uid, body }));
    res.status(201).json({ ok: true });
  }));
  // Documents : le client ne voit que les fichiers partagés ; type vérifié sur les premiers octets.
  const types = { pdf: '25504446', png: '89504e47', jpg: 'ffd8ff', docx: '504b0304', xlsx: '504b0304' };
  r.post('/:id/documents', load, express.raw({ type: 'application/octet-stream', limit: '10mb' }), wrap(async (req, res) => {
    const c = req.dossier, internal = staff(req.me, c);
    if (internal && !req.me.can('manage_documents')) return fail(res, 'Permission de gérer les documents requise.');
    const name = String(req.query.name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-100);
    const ext = name.split('.').pop().toLowerCase();
    if (!Buffer.isBuffer(req.body) || !Object.hasOwn(types, ext) || !req.body.toString('hex', 0, 4).startsWith(types[ext]))
      return fail(res, 'Fichier refusé : PDF, PNG, JPG, DOCX ou XLSX uniquement.', 400);
    const path = `${c.id}/${randomUUID()}.${ext}`;
    must(await db.storage.from('dossiers').upload(path, req.body, { contentType: { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' }[ext] ?? 'application/octet-stream' }));
    const visible = !internal || req.query.visible === '1';
    must(await db.from('case_documents').insert({ case_id: c.id, uploader_id: req.me.uid, name, path, size: req.body.length, visible, category: CATEGORIES.includes(req.query.category) ? req.query.category : 'Autre' }));
    if (visible) await history(c.id, `Document ajouté : ${name}`);
    await log(req.me.uid, 'document_depose', c.id);
    res.status(201).json({ ok: true });
  }));
  r.get('/:id/documents/:doc', load, wrap(async (req, res) => {
    const f = must(await db.from('case_documents').select('name,path,visible').eq('id', req.params.doc).eq('case_id', req.dossier.id).maybeSingle());
    const reads = staff(req.me, req.dossier) && req.me.can('view_documents');
    if (!f || (!reads && !(f.visible && owner(req.me, req.dossier)))) return fail(res, 'Document introuvable', 404);
    await log(req.me.uid, 'document_telecharge', req.params.doc);
    res.redirect(must(await db.storage.from('dossiers').createSignedUrl(f.path, 60, req.query.apercu ? {} : { download: f.name })).signedUrl);
  }));
  r.delete('/:id', load, wrap(async (req, res) => {
    const id = req.dossier.id;
    if (!staff(req.me, req.dossier) || !req.me.can('delete_cases')) return fail(res, 'Permission delete_cases requise.');
    if (must(await db.from('invoices').select('id').eq('case_id', id).limit(1)).length) return fail(res, 'Ce dossier a une facture : archivez-le plutôt.', 409);
    const paths = must(await db.from('case_documents').select('path').eq('case_id', id)).map(d => d.path);
    for (const table of ['case_documents', 'case_notes', 'case_history', 'case_assignments']) must(await db.from(table).delete().eq('case_id', id));
    must(await db.from('legal_cases').delete().eq('id', id));
    if (paths.length) must(await db.storage.from('dossiers').remove(paths));
    await log(req.me.uid, 'dossier_supprime', req.dossier.reference);
    res.json({ ok: true });
  }));
  return r;
}
