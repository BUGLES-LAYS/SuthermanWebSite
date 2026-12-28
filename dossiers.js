const $ = s => document.querySelector(s), A = '/api/dossiers';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const day = d => new Date(d).toLocaleDateString('fr-FR');
let current;
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
const options = (select, pairs) => select.replaceChildren(...pairs.map(([v, t]) => new Option(t, v)));
async function load() {
  const d = await api(A), same = a => a.map(x => [x, x]);
  $('#msg').textContent = d.cases.length ? '' : 'Aucun dossier pour le moment.';
  $('#list').replaceChildren(...d.cases.map(c => {
    const b = el('button', 'Ouvrir'); b.onclick = () => open(c.id).catch(fail);
    return el('li', el('span', `${c.reference}, ${c.title} (${c.status})`), b);
  }));
  options($('#edit').status, same(d.statuses));
  for (const f of ['#edit', '#create']) options($(f).priority, same(d.priorities));
  $('#create').priority.value = 'Normale';
  const emps = d.employees.map(e => [e.id, e.display_name]);
  options($('#edit').collaborator_id, [['', 'Aucun'], ...emps]);
  options($('#create').lead_id, emps);
  options($('#create').character_id, d.characters.map(c => [c.id, `${c.first_name} ${c.last_name}`]));
  $('#create').hidden = !d.create;
}
async function open(id) {
  $('#edit').hidden = $('#note').hidden = true;
  const c = await api(`${A}/${id}`); current = id;
  $('#detail').replaceChildren(el('h2', `${c.reference}, ${c.title}`),
    el('p', `${c.domain}. Client : ${c.client}. Responsable : ${c.lead}. Ouvert le ${day(c.created_at)}. Statut : ${c.status}.${c.due_date ? ` Échéance : ${day(c.due_date)}.` : ''}`),
    el('article', c.description), el('h3', 'Historique'), ...c.history.map(h => el('div', `${day(h.created_at)} : ${h.label}`)),
    ...(c.staff ? [el('p', `Équipe : ${c.team.join(', ')}`), el('h3', 'Notes internes'), ...c.notes.map(n => el('article', `${day(n.created_at)}\n${n.body}`))] : []));
  $('#detail').append(el('h3', 'Documents'), ...c.documents.map(x => el('div',
    Object.assign(el('a', x.name), { href: `${A}/${id}/documents/${x.id}` }), ...(/\.(pdf|png|jpg)$/i.test(x.name) ? [' ', Object.assign(el('a', 'Aperçu'), { href: `${A}/${id}/documents/${x.id}?apercu=1`, target: '_blank', rel: 'noopener' })] : []), ` ${x.category ?? ''} (${day(x.created_at)}${c.staff ? (x.visible ? ', partagé avec le client' : ', interne') : ''})`)));
  // Frise : l'étape actuelle et celles déjà passées ; « Archivé » correspond à la frise complète.
  const steps = ['Nouveau', 'En cours d\'examen', 'En attente de documents', 'En traitement', 'Audience programmée', 'Terminé'];
  const at = c.status === 'Archivé' ? steps.length - 1 : steps.indexOf(c.status);
  const frise = el('ol', ...steps.map((s, i) => Object.assign(el('li', s), { className: i < at ? 'done' : i === at ? 'now' : '' })));
  frise.className = 'frise'; frise.setAttribute('aria-label', `Avancement : ${c.status}`);
  $('#detail').querySelector('h2').after(frise);
  if (c.upload) $('#detail').append(uploader(id, c.staff));
  if (c.remove) {
    const del = el('button', 'Supprimer le dossier');
    del.onclick = async () => {
      if (!confirm('Supprimer définitivement ce dossier et ses documents ?')) return;
      const r = await fetch(`${A}/${id}`, { method: 'DELETE' });
      if (r.ok) location.reload(); else $('#msg').textContent = (await r.json()).error;
    };
    $('#detail').append(del);
  }
  const f = $('#edit');
  if (c.edit) { f.status.value = c.status; f.priority.value = c.priority; f.due_date.value = c.due_date ?? ''; f.hidden = false; }
  $('#note').hidden = !c.staff;
}
function uploader(id, staff) {
  const input = Object.assign(el('input'), { type: 'file', required: true, accept: '.pdf,.png,.jpg,.docx,.xlsx' });
  const share = Object.assign(el('input'), { type: 'checkbox' });
  const box = el('label', share, ' Partager avec le client'); box.className = 'check';
  const category = el('select', ...['Autre', 'Pièce d’identité', 'Preuve', 'Contrat', 'Procédure', 'Correspondance'].map(v => new Option(v, v)));
  category.setAttribute('aria-label', 'Catégorie du document');
  const button = el('button', 'Déposer le document'); button.className = 'btn';
  const form = el('form', category, el('label', 'Fichier (10 Mo maximum)', input), ...(staff ? [box] : []), button);
  form.onsubmit = async e => {
    e.preventDefault(); button.disabled = true; $('#msg').textContent = 'Envoi…';
    const file = input.files[0];
    try {
      const r = await fetch(`${A}/${id}/documents?name=${encodeURIComponent(file.name)}&visible=${share.checked ? 1 : 0}&category=${encodeURIComponent(category.value)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
      if (!r.ok) throw new Error(r.status === 413 ? 'Fichier trop volumineux.' : (await r.json()).error);
      await open(id); $('#msg').textContent = 'Document déposé.';
    } catch (x) { fail(x); button.disabled = false; }
  };
  return form;
}
const submit = (form, url, after) => $(form).onsubmit = async e => {
  e.preventDefault(); const f = e.target;
  try { const d = await api(url(), Object.fromEntries(new FormData(f))); f.reset(); await load(); await open(after?.(d) ?? current); $('#msg').textContent = 'Enregistré.'; } catch (x) { fail(x); }
};
submit('#edit', () => `${A}/${current}`);
submit('#note', () => `${A}/${current}/notes`);
submit('#create', () => A, d => d.id);
load().catch(fail);
