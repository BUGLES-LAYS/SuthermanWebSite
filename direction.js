const $ = s => document.querySelector(s), A = '/api/direction';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const LABELS = { view_clients: 'Consulter les clients', manage_clients: 'Modifier les clients', create_cases: 'Créer des dossiers', edit_cases: 'Modifier les dossiers', delete_cases: 'Supprimer des dossiers', view_documents: 'Consulter les documents', manage_documents: 'Gérer les documents', manage_appointments: 'Gérer les rendez-vous', manage_tasks: 'Gérer les tâches', manage_employees: 'Gérer les employés', manage_roles: 'Gérer les grades', manage_finances: 'Gérer les finances', view_confidential_messages: 'Consulter les correspondances confidentielles', manage_announcements: 'Gérer les annonces', view_activity_logs: 'Consulter le journal', manage_platform: 'Administrer la plateforme' };
let editing = null, data;
async function sheet(id) {
  const d = await api(`${A}/employees/${id}`);
  const list = (title, rows) => [el('h3', title), ...(rows.length ? rows.map(r => el('p', r)) : [el('p', 'Rien pour le moment.')])];
  const select = el('select', ...d.others.map(c => new Option(c.label, c.id))), assign = el('button', 'Affecter ce dossier');
  select.setAttribute('aria-label', 'Dossier à affecter');
  assign.onclick = () => api(`${A}/employees/${id}/cases`, { case_id: select.value }).then(() => sheet(id)).catch(e => { $('#msg').textContent = e.message; });
  const reset = el('button', 'Réinitialiser son personnage professionnel');
  reset.onclick = () => confirm('Cet employé devra choisir à nouveau son personnage professionnel.') && api(`${A}/employees/${id}/personnage`, {}).then(() => { $('#msg').textContent = 'Personnage professionnel réinitialisé.'; }).catch(e => { $('#msg').textContent = e.message; });
  const box = el('article', el('h2', d.name), reset, ...list('Dossiers', d.cases), ...(d.others.length ? [select, assign] : []),
    ...list('Tâches ouvertes', d.tasks.map(t => `${t.title} (${t.status})`)),
    ...list('Activité récente', d.activity.map(a => `${a.action.replaceAll('_', ' ')}, ${new Date(a.created_at).toLocaleString('fr-FR')}`)));
  $('#sheet').replaceChildren(box); box.scrollIntoView({ behavior: 'smooth' });
}
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const item = (label, action) => { const b = el('button', 'Modifier'); b.type = 'button'; b.onclick = action; return el('li', el('span', label), b); };
function editRole(x) {
  editing = x?.id ?? null; const f = $('#role'); f.reset();
  if (!x) return;
  f.elements.name.value = x.name; f.description.value = x.description ?? ''; f.level.value = x.level; f.active.checked = x.active;
  for (const c of f.querySelectorAll('[name=p]')) c.checked = x.role_permissions.some(p => p.permission_code === c.value);
  f.scrollIntoView();
}
async function load() {
  data = await api(A);
  $('#perms').replaceChildren(el('legend', 'Permissions'), ...data.permissions.map(code => {
    const c = Object.assign(el('input'), { type: 'checkbox', name: 'p', value: code });
    const l = el('label', c, ' ' + (LABELS[code] ?? code)); l.className = 'check'; return l;
  }));
  $('#emp').role_id.replaceChildren(...data.roles.map(x => new Option(x.name, x.id)));
  $('#roles').replaceChildren(...data.roles.map(x => item(`${x.name}, niveau ${x.level}${x.active ? '' : ' (inactif)'}`, () => editRole(x))));
  $('#emps').replaceChildren(...data.employees.map(e => item(`${e.display_name}, ${data.roles.find(x => x.id === e.employee_roles[0]?.role_id)?.name ?? 'sans grade'}${e.active ? '' : ' (désactivé)'}`, () => {
    const f = $('#emp'); f.display_name.value = e.display_name; f.role_id.value = e.employee_roles[0]?.role_id ?? ''; f.active.checked = e.active; f.discord_id.value = e.discord_id ?? ''; f.discord_id.focus();
    $('#msg').textContent = 'Modifiez puis enregistrez.';
  })));
  [...$('#emps').children].forEach((li, i) => {
    const b = el('button', 'Fiche'); b.type = 'button'; b.onclick = () => sheet(data.employees[i].id).catch(e => { $('#msg').textContent = e.message; });
    li.append(b);
  });
}
async function save(url, body) {
  try { await api(url, body); await load(); $('#msg').textContent = 'Enregistré.'; } catch (e) { $('#msg').textContent = e.message; }
  scrollTo(0, 0);
}
$('#emp').onsubmit = e => { e.preventDefault(); const f = e.target; if (f.active.checked || confirm('Désactiver ce compte ?')) save(`${A}/employees`, { ...Object.fromEntries(new FormData(f)), active: f.active.checked }); };
$('#role').onsubmit = e => { e.preventDefault(); const f = e.target, d = new FormData(f); save(`${A}/roles${editing ? '/' + editing : ''}`, { name: d.get('name'), description: d.get('description'), level: Number(d.get('level')), active: f.active.checked, permissions: d.getAll('p') }); editing = null; f.reset(); };
$('#new').onclick = () => editRole(null);
load().catch(e => { $('#msg').textContent = e.message; });

