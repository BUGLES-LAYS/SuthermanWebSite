const $ = s => document.querySelector(s);
async function load() {
  const r = await fetch('/api/notifications');
  if (r.status === 401) return location.href = '/';
  if (!r.ok) throw new Error('Impossible de charger les notifications.');
  const { list, unread } = await r.json();
  $('#list').replaceChildren(...list.map(n => {
    const li = document.createElement('li'), a = document.createElement('a'), when = document.createElement('small');
    a.href = n.link; a.textContent = n.read_at ? n.label : `● ${n.label}`;
    when.textContent = new Date(n.created_at).toLocaleString('fr-FR');
    li.append(a, when); return li;
  }));
  $('#msg').textContent = list.length ? `${unread} non lue(s)` : 'Aucune notification.';
  $('#read').hidden = !unread;
}
const fail = e => { $('#msg').textContent = e.message; };
$('#read').onclick = () => fetch('/api/notifications/lues', { method: 'POST' }).then(r => { if (!r.ok) throw new Error('Échec, réessayez.'); location.reload(); }).catch(fail);
load().catch(fail);
