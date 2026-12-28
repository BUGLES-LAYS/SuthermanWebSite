const $ = s => document.querySelector(s), A = '/api/travail';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
async function load() {
  if ($('#stats')) {
    const d = await api(A + '/dashboard');
    $('h1').textContent = d.name ? `Bonjour, ${d.name}` : 'Bonjour';
    $('#msg').textContent = d.characters ? '' : 'Commencez par créer votre personnage dans « Mes personnages ».';
    $('#stats').replaceChildren(...d.stats.map(([label, n, href]) => Object.assign(el('a', el('strong', String(n)), el('span', label)), { href })));
    return;
  }
  const d = await api(A + '/tasks');
  $('#msg').textContent = d.tasks.length ? '' : 'Aucune tâche.';
  $('#list').replaceChildren(...d.tasks.map(t => {
    const s = el('select', ...['À faire', 'En cours', 'Terminée'].map(v => new Option(v, v, false, v === t.status)));
    s.setAttribute('aria-label', 'Statut'); s.style.width = 'auto';
    s.onchange = () => api(`${A}/tasks/${t.id}`, { status: s.value }).then(load).catch(fail);
    const note = el('input'); note.placeholder = 'Commenter (Entrée)'; note.maxLength = 1000; note.setAttribute('aria-label', 'Commentaire');
    note.onkeydown = e => { if (e.key === 'Enter' && note.value.trim()) api(`${A}/tasks/${t.id}/comments`, { body: note.value }).then(load).catch(fail); };
    const comments = (t.task_comments ?? []).flatMap(c => [el('br'), el('small', `• ${c.body}`)]);
    return el('li', el('span', t.title, ...comments, el('br'), note, el('br'), el('small', `${t.employees.display_name}, priorité ${t.priority.toLowerCase()}${t.due_date ? `, pour le ${t.due_date.split('-').reverse().join('/')}` : ''}`)), s);
  }));
  $('#add').hidden = !d.manage;
  $('#add').elements.assignee_id.replaceChildren(...d.employees.map(e => new Option(e.display_name, e.id)));
}
if ($('#add')) $('#add').onsubmit = e => { e.preventDefault(); const f = e.target; api(A + '/tasks', Object.fromEntries(new FormData(f))).then(() => { f.reset(); return load(); }).catch(fail); };
load().catch(fail);
