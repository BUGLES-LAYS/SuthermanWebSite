import express from 'express';
import { alerte } from './alerte.js';
import https from 'node:https';
import session from 'cookie-session';
import confidentiel from './confidentiel.js';
import direction from './direction.js';
import dossiers from './dossiers.js';
import cabinet from './cabinet.js';
import site from './site.js';
import espaces from './espaces.js';
import travail from './travail.js';
import finances from './finances.js';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

try { process.loadEnvFile(); } catch {}
const env = process.env;
for (const k of ['BASE_URL','SESSION_SECRET','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','DISCORD_GUILD_ID'])
  if (!env[k]) { console.error(`Variable manquante : ${k}`); process.exit(1); }
const BASE = new URL(env.BASE_URL).origin;
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const must = ({ data, error }) => { if (error) throw error; return data; };
const log = async (user_id, action, target) => {
  must(await db.from('activity_logs').insert({ user_id, action, target }));
  // Copie dans le salon de logs : auteur et action seulement, sans contenu. Sans attendre Discord.
  if (env.DISCORD_LOGS_WEBHOOK_URL) Promise.resolve(db.from('users').select('discord_id').eq('id', user_id).maybeSingle())
    .then(({ data }) => alerte(`📋 ${data?.discord_id ? `<@${data.discord_id}>` : 'Compte inconnu'} : ${action.replaceAll('_', ' ')}`, 'DISCORD_LOGS_WEBHOOK_URL'))
    .catch(e => console.error('Log Discord :', e.message));
};
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

// Appel à Discord. Le code d'échec est écrit dans la console, jamais les secrets.
const discord = (path, headers = {}, body) => new Promise((resolve, reject) => {
  const q = https.request(`https://discord.com${path}`, { method: body ? 'POST' : 'GET', headers: {
    'User-Agent': `DiscordBot (${BASE}, 1.0)`, ...(body && { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }), ...headers } }, r => {
    let text = ''; r.setEncoding('utf8'); r.on('data', d => { text += d; }); r.on('error', reject);
    r.on('end', () => {
      let data = null; try { data = JSON.parse(text); } catch {}
      if (r.statusCode !== 200) console.error(`Discord ${path} : HTTP ${r.statusCode}, ${data?.error ?? data?.message ?? text.slice(0, 200)}`);
      resolve({ status: r.statusCode, data: r.statusCode === 200 ? data : null });
    });
  });
  q.on('error', reject); q.setTimeout(10000, () => q.destroy(new Error('Discord ne répond pas'))); q.end(body);
});

const app = express();
app.use((req, res, next) => {
  res.set({ 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Strict-Transport-Security': 'max-age=31536000' });
  if (!['GET','HEAD'].includes(req.method) && req.get('origin') !== BASE) return res.status(403).json({ error: 'Origine refusée' });
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(session({ name: 'sl', secret: env.SESSION_SECRET, httpOnly: true, sameSite: 'lax', secure: BASE.startsWith('https'), maxAge: 8 * 3600e3 }));
// Anti-abus : 30 écritures par minute et par compte.
const ecritures = new Map();
setInterval(() => ecritures.clear(), 60e3).unref();
app.use('/api', (req, res, next) => {
  const uid = req.session.uid;
  if (!uid || ['GET', 'HEAD'].includes(req.method)) return next();
  const n = (ecritures.get(uid) ?? 0) + 1; ecritures.set(uid, n);
  return n > 30 ? res.status(429).json({ error: 'Trop d’actions. Patientez une minute.' }) : next();
});
if (BASE.startsWith('https')) app.set('trust proxy', 1);
app.use(express.static('public'));

const ROLES = { employe: '1523313605645303919', client: '1403430676056768694', membre: '1329493010039439360', technique: '1527078794794500116' };
const REDIRECT = `${BASE}/auth/discord/return`;
app.get('/auth/discord', (req, res) => {
  if (req.session.uid && req.session.level) return res.redirect(req.session.cid ? '/tableau.html' : '/selection.html');
  req.session.state = randomBytes(16).toString('hex');
  res.redirect('https://discord.com/oauth2/authorize?' + new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID, response_type: 'code', scope: 'identify guilds.members.read', redirect_uri: REDIRECT, state: req.session.state }));
});

app.get('/auth/discord/return', wrap(async (req, res) => {
  const { code, state } = req.query, expected = req.session.state;
  req.session.state = null;
  const refuse = why => res.status(401).type('text').send(`${why} Revenez à l'accueil et réessayez.`);
  if (!expected || state !== expected || typeof code !== 'string') return refuse('Connexion Discord annulée ou expirée.');
  const token = await discord('/api/oauth2/token', {}, new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT,
    client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET }).toString());
  if (!token.data?.access_token) return refuse(`Discord a refusé la connexion (HTTP ${token.status}).`);
  const me = await discord('/api/users/@me', { Authorization: `Bearer ${token.data.access_token}` });
  if (!/^\d{17,20}$/.test(me.data?.id)) return refuse(`Profil Discord illisible (HTTP ${me.status}).`);
  const member = await discord(`/api/users/@me/guilds/${env.DISCORD_GUILD_ID}/member`, { Authorization: `Bearer ${token.data.access_token}` });
  if (!member.data) return refuse(member.status === 404 ? 'Vous devez d’abord rejoindre le serveur Discord du cabinet.' : `Impossible de lire vos rôles Discord (HTTP ${member.status}).`);
  const has = role => member.data.roles.includes(role);
  // Accès complet : le CEO et le rôle technique. Recalculé à chaque connexion.
  const full = me.data.id === env.CEO_DISCORD_ID || has(ROLES.technique);
  const level = full ? 'full' : has(ROLES.employe) ? 'staff' : has(ROLES.client) ? 'client' : has(ROLES.membre) ? 'member' : null;
  if (!level) return refuse('Aucun rôle Discord ne vous donne accès au site.');
  const row = { discord_id: me.data.id, last_login_at: new Date().toISOString(), is_ceo: full };
  const user = must(await db.from('users').upsert(row, { onConflict: 'discord_id' }).select().single());
  if (has(ROLES.employe)) must(await db.from('employees').upsert({ user_id: user.id, display_name: String(member.data.nick || me.data.global_name || me.data.username).slice(0, 80) }, { onConflict: 'user_id', ignoreDuplicates: true }));
  else must(await db.from('employees').update({ active: false }).eq('user_id', user.id));
  req.session = { uid: user.id, level };
  await log(user.id, 'connexion');
  res.redirect('/selection.html');
}));
app.post('/auth/logout', (req, res) => { req.session = null; res.json({ ok: true }); });

const auth = (req, res, next) => req.session.uid && req.session.level ? next() : res.status(401).json({ error: 'Connexion requise' });
app.get('/api/characters', auth, wrap(async (req, res) => {
  res.json(must(await db.from('characters').select('id,slot,first_name,last_name,birth_date,phone')
    .eq('user_id', req.session.uid).eq('status', 'active').order('slot')));
}));
const clean = b => {
  const v = { first_name: String(b.first_name ?? '').trim(), last_name: String(b.last_name ?? '').trim(),
    birth_date: String(b.birth_date ?? ''), phone: String(b.phone ?? '').trim() || null };
  return v.first_name && v.last_name && v.first_name.length <= 40 && v.last_name.length <= 40
    && /^\d{4}-\d{2}-\d{2}$/.test(v.birth_date) && !isNaN(Date.parse(v.birth_date)) && (v.phone?.length ?? 0) <= 30 ? v : null;
};
app.post('/api/characters/:id/select', auth, wrap(async (req, res) => {
  const c = must(await db.from('characters').select('id').eq('id', req.params.id).eq('user_id', req.session.uid).eq('status', 'active').maybeSingle());
  if (!c) return res.status(404).json({ error: 'Personnage introuvable' });
  req.session.cid = c.id;
  res.json({ ok: true });
}));
app.post('/api/characters', auth, wrap(async (req, res) => {
  const v = clean(req.body); if (!v) return res.status(400).json({ error: 'Vérifiez le prénom, le nom et la date.' });
  const used = must(await db.from('characters').select('slot').eq('user_id', req.session.uid).eq('status', 'active')).map(c => c.slot);
  const slot = [1,2,3,4].find(n => !used.includes(n));
  if (!slot) return res.status(409).json({ error: 'Limite de quatre personnages atteinte.' });
  const c = must(await db.from('characters').insert({ ...v, slot, user_id: req.session.uid }).select().single());
  await log(req.session.uid, 'personnage_cree', c.id);
  res.status(201).json(c);
}));
app.put('/api/characters/:id', auth, wrap(async (req, res) => {
  const v = clean(req.body); if (!v) return res.status(400).json({ error: 'Vérifiez le prénom, le nom et la date.' });
  const rows = must(await db.from('characters').update(v).eq('id', req.params.id).eq('user_id', req.session.uid).eq('status', 'active').select('id'));
  if (!rows.length) return res.status(404).json({ error: 'Personnage introuvable' });
  await log(req.session.uid, 'personnage_modifie', req.params.id);
  res.json({ ok: true });
}));
// Archivage plutôt que suppression : les futurs dossiers resteront rattachés.
app.delete('/api/characters/:id', auth, wrap(async (req, res) => {
  const own = must(await db.from('characters').select('id').eq('id', req.params.id).eq('user_id', req.session.uid).maybeSingle());
  if (!own) return res.status(404).json({ error: 'Personnage introuvable' });
  const cases = must(await db.from('legal_cases').select('status').eq('character_id', own.id));
  if (cases.some(c => !['Terminé', 'Archivé'].includes(c.status))) return res.status(409).json({ error: 'Suppression impossible : ce personnage a un dossier en cours.' });
  const rows = must(await db.from('characters').update({ status: 'archived' }).eq('id', req.params.id).eq('user_id', req.session.uid).select('id'));
  if (!rows.length) return res.status(404).json({ error: 'Personnage introuvable' });
  await log(req.session.uid, 'personnage_archive', req.params.id);
  res.json({ ok: true });
}));
// Alerte à chaque message envoyé avec succès, jamais avec son contenu.
const MESSAGES = [[/^\/api\/cabinet\/messages(\/files)?$/, '💬 Nouveau message dans « Rendez-vous et messages ».'],
  [/^\/api\/travail\/chats\/[^/]+(\/files)?$/, '👥 Nouveau message dans la messagerie interne.'],
  [/^\/api\/confidentiel(\/[^/]+\/messages)?\/?$/, '🔒 Nouveau message dans la correspondance confidentielle.']];
app.use((req, res, next) => {
  const found = req.method === 'POST' && MESSAGES.find(([path]) => path.test(req.originalUrl.split('?')[0]));
  if (found) res.on('finish', () => { if (res.statusCode < 300) alerte(found[1]); });
  next();
});
// Les espaces privés exigent un personnage. Les droits du cabinet ne valent que sur le personnage professionnel.
const PRIVE = ['dossiers', 'cabinet', 'confidentiel', 'finances', 'espaces', 'direction', 'travail', 'site', 'notifications'].map(n => `/api/${n}`);
app.use(PRIVE, wrap(async (req, res, next) => {
  const { uid, cid } = req.session, url = req.originalUrl.split('?')[0];
  req.pro = false;
  if (!uid || (req.method === 'GET' && /^\/api\/site\/(team|content)$/.test(url)) || url === '/api/site/contact') return next();
  const c = cid ? must(await db.from('characters').select('id').eq('id', cid).eq('user_id', uid).eq('status', 'active').maybeSingle()) : null;
  if (!c) return url === '/api/travail/me' ? next() : res.status(403).json({ error: 'Choisissez d’abord un personnage.' });
  req.pro = must(await db.from('users').select('work_character_id').eq('id', uid).single()).work_character_id === c.id;
  next();
}));
// Choix du personnage professionnel : une seule fois pour un employé, libre pour le CEO et le rôle technique.
async function metier(uid) {
  const u = must(await db.from('users').select('is_ceo,work_character_id').eq('id', uid).single());
  const emp = must(await db.from('employees').select('id').eq('user_id', uid).eq('active', true).maybeSingle());
  const work = u.work_character_id && must(await db.from('characters').select('id').eq('id', u.work_character_id).eq('status', 'active').maybeSingle());
  return { staff: u.is_ceo || !!emp, ceo: u.is_ceo, work: work ? u.work_character_id : null };
}
app.get('/api/pro', auth, wrap(async (req, res) => res.json(await metier(req.session.uid))));
app.post('/api/characters/:id/pro', auth, wrap(async (req, res) => {
  const uid = req.session.uid, m = await metier(uid);
  const c = must(await db.from('characters').select('id').eq('id', req.params.id).eq('user_id', uid).eq('status', 'active').maybeSingle());
  if (!c || !m.staff) return res.status(403).json({ error: 'Choix impossible.' });
  if (m.work && !m.ceo) return res.status(403).json({ error: 'Demandez à la direction de réinitialiser votre personnage professionnel.' });
  must(await db.from('users').update({ work_character_id: c.id }).eq('id', uid));
  await log(uid, 'personnage_pro_choisi', c.id);
  res.json({ ok: true });
}));
app.get('/api/notifications', auth, wrap(async (req, res) => {
  const mine = () => db.from('notifications');
  const list = must(await mine().select('id,label,link,read_at,created_at').eq('user_id', req.session.uid).order('id', { ascending: false }).limit(50));
  const { count, error } = await mine().select('id', { count: 'exact', head: true }).eq('user_id', req.session.uid).is('read_at', null);
  if (error) throw error;
  res.json({ unread: count, list });
}));
app.post('/api/notifications/lues', auth, wrap(async (req, res) => {
  must(await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', req.session.uid).is('read_at', null));
  res.json({ ok: true });
}));
// Le rôle « membre » n'a pas accès aux espaces réservés aux clients.
app.use(['/api/dossiers', '/api/finances', '/api/confidentiel'], (req, res, next) =>
  req.session.level === 'member' ? res.status(403).json({ error: 'Réservé aux clients du cabinet.' }) : next());
app.use('/api/confidentiel', confidentiel({ db, must, log, wrap, auth }));
app.use('/api/direction', direction({ db, must, log, wrap, auth }));
app.use('/api/dossiers', dossiers({ db, must, log, wrap, auth }));
app.use('/api/finances', finances({ db, must, log, wrap, auth }));
app.use('/api/site', site({ db, must, log, wrap, auth }));
app.use('/api/travail', travail({ db, must, log, wrap, auth }));
app.use('/api/espaces', espaces({ db, must, log, wrap, auth }));
app.use('/api/cabinet', cabinet({ db, must, log, wrap, auth }));
app.use((err, req, res, next) => {
  if (err.status === 413) return res.status(413).json({ error: 'Envoi trop volumineux (fichiers : 10 Mo maximum).' });
  if (err.status === 400 || err.code === '22P02') return res.status(400).json({ error: 'Requête invalide.' });
  // Repère affiché à l'écran : adresse appelée et code technique, sans donnée sensible. Détail complet dans la console.
  const ref = `${req.method} ${req.originalUrl.split('?')[0]}, ${String(err.code || err.name || 'inconnu').slice(0, 30)}`;
  console.error(`ERREUR [${ref}]`, err);
  res.status(500).json({ error: `Erreur serveur (${ref}). Réessayez.` });
});
app.listen(env.PORT || 3000, '0.0.0.0', () => console.log('Sutherman Lawyer démarré'));
