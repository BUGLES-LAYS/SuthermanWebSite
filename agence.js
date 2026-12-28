// Statut de l'agence : visible partout où la zone existe, bouton réservé au personnel.
(async () => {
  const box = document.querySelector('#agence');
  if (!box) return;
  const get = url => fetch(url).then(r => r.ok ? r.json() : {});
  const button = box.querySelector('button');
  let open = (await get('/api/site/content')).agence === 'ouverte';
  const staff = button ? (await get('/api/travail/me')).staff : false;
  const draw = () => {
    box.className = open ? 'open' : 'closed';
    box.querySelector('strong').textContent = open ? 'Agence ouverte' : 'Agence fermée';
    if (button) { button.hidden = !staff; button.textContent = open ? 'Fermer l’agence' : 'Ouvrir l’agence'; }
    box.hidden = false;
  };
  if (button) button.onclick = async () => {
    if (!confirm(open ? 'Fermer l’agence et l’annoncer ?' : 'Ouvrir l’agence et l’annoncer ?')) return;
    button.disabled = true;
    const r = await fetch('/api/travail/agence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open: !open }) });
    button.disabled = false;
    if (r.ok) { open = !open; draw(); } else document.querySelector('#msg').textContent = 'Changement impossible, réessayez.';
  };
  draw();
})().catch(() => {});
