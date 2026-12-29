import express from 'express';
import { randomUUID } from 'node:crypto';

export default function confidentiel({ db, must, log, wrap, auth }) {
  const r = express.Router(); r.use(auth);
  const now = () => new Date().toISOString();
  // Direction : CEO, ou employé actif dont un grade actif porte la permission. Relu à chaque requête.
  const isDirection = async (uid, pro) => {
    if (pro === false) return false;
    if (must(await db.from('users').select('is_ceo').eq('id', uid).single()).is_ceo) return true;
    const e = must(await db.from('employees').select('employee_roles(roles(active,role_permissions(permission_code)))').eq('user_id', uid).eq('active', true).maybeSingle());
    return !!e?.employee_roles.some(x => x.roles.active && x.roles.role_permissions.some(p => p.permission_code === 'view_confidential_messages'));
  };
  const load = wrap(async (req, res, next) => {
    req.dir = await isDirection(req.session.uid, req.pro);
    const c = must(await db.from('confidential_conversations').select('*').eq('id', req.params.id).maybeSingle());
    if (!c || (c.owner_id !== req.session.uid && !req.dir)) return res.status(404).json({ error: 'Conversation introuvable' });
    req.conv = c; next();
  });
  const text = (v, max) => { const s = String(v ?? '').trim(); return s && s.length <= max ? s : null; };
  const post = async (cid, uid, body) => {
    const m = must(await db.from('confidential_messages').insert({ conversation_id: cid, sender_id: uid, body }).select().single());
    must(await db.from('confidential_conversations').update({ updated_at: now(), status: 'open' }).eq('id', cid));
    return m;
  };
  r.get('/', wrap(async (req, res) => {
    const uid = req.session.uid, direction = await isDirection(uid, req.pro);
    let q = db.from('confidential_conversations').select('*, users!owner_id(discord_id, characters!characters_user_id_fkey(first_name,last_name,status), employees(display_name,active))').order('updated_at', { ascending: false });
    if (!direction) q = q.eq('owner_id', uid);
    const reads = must(await db.from('confidential_reads').select('*').eq('user_id', uid));
    res.json({ direction, conversations: must(await q).map(c => {
      const emp = [c.users.employees].flat().find(e => e?.active), ch = c.users.characters.find(x => x.status === 'active');
      const read = reads.find(x => x.conversation_id === c.id);
      return { id: c.id, subject: c.subject, status: c.status, date: c.updated_at, type: emp ? 'Employé' : 'Client',
        from: emp?.display_name ?? (ch ? `${ch.first_name} ${ch.last_name}` : c.users.discord_id),
        unread: !read || new Date(read.read_at) < new Date(c.updated_at) };
    }) });
  }));
  r.post('/', wrap(async (req, res) => {
    const subject = text(req.body.subject, 120), body = text(req.body.body, 5000);
    if (!subject || !body) return res.status(400).json({ error: 'Objet et message obligatoires.' });
    const c = must(await db.from('confidential_conversations').insert({ owner_id: req.session.uid, subject }).select().single());
    await post(c.id, req.session.uid, body);
    res.status(201).json({ id: c.id });
  }));
  r.get('/:id', load, wrap(async (req, res) => {
    const messages = must(await db.from('confidential_messages').select('id,sender_id,body,created_at,confidential_attachments(id,name,size)').eq('conversation_id', req.conv.id).order('created_at'));
    if (req.conv.owner_id !== req.session.uid) await log(req.session.uid, 'consultation_confidentielle', req.conv.id);
    must(await db.from('confidential_reads').upsert({ conversation_id: req.conv.id, user_id: req.session.uid, read_at: now() }));
    res.json({ direction: req.dir, status: req.conv.status, messages: messages.map(({ sender_id, ...m }) => ({ ...m, mine: sender_id === req.session.uid })) });
  }));
  r.post('/:id/messages', load, wrap(async (req, res) => {
    const body = text(req.body.body, 5000); if (!body) return res.status(400).json({ error: 'Message vide ou trop long.' });
    res.status(201).json({ id: (await post(req.conv.id, req.session.uid, body)).id });
  }));
  r.post('/:id/status', load, wrap(async (req, res) => {
    if (!req.dir || !['open','treated','archived'].includes(req.body.status)) return res.status(403).json({ error: 'Action refusée' });
    must(await db.from('confidential_conversations').update({ status: req.body.status }).eq('id', req.conv.id));
    res.json({ ok: true });
  }));
  // Fichiers : corps brut, type vérifié sur les premiers octets, 10 Mo maximum.
  const types = { pdf: '25504446', png: '89504e47', jpg: 'ffd8ff', docx: '504b0304', xlsx: '504b0304' };
  r.post('/:id/messages/:mid/files', load, express.raw({ type: 'application/octet-stream', limit: '10mb' }), wrap(async (req, res) => {
    const m = must(await db.from('confidential_messages').select('id').eq('id', req.params.mid).eq('conversation_id', req.conv.id).eq('sender_id', req.session.uid).maybeSingle());
    const name = String(req.query.name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-100);
    const ext = name.split('.').pop().toLowerCase();
    if (!m || !Buffer.isBuffer(req.body) || !Object.hasOwn(types, ext) || !req.body.toString('hex', 0, 4).startsWith(types[ext]))
      return res.status(400).json({ error: `Fichier refusé : ${name}` });
    const path = `${req.conv.id}/${randomUUID()}.${ext}`;
    must(await db.storage.from('confidentiel').upload(path, req.body, { contentType: 'application/octet-stream' }));
    must(await db.from('confidential_attachments').insert({ message_id: m.id, path, name, size: req.body.length }));
    res.status(201).json({ ok: true });
  }));
  r.get('/:id/files/:fid', load, wrap(async (req, res) => {
    const f = must(await db.from('confidential_attachments').select('path,name,confidential_messages!inner(conversation_id)').eq('id', req.params.fid).eq('confidential_messages.conversation_id', req.conv.id).maybeSingle());
    if (!f) return res.status(404).json({ error: 'Fichier introuvable' });
    await log(req.session.uid, 'telechargement_confidentiel', req.params.fid);
    res.redirect(must(await db.storage.from('confidentiel').createSignedUrl(f.path, 60, { download: f.name })).signedUrl);
  }));
  return r;
}
