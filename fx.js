// Effets visuels. Le site reste entièrement utilisable sans eux.
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = s => document.querySelectorAll(s);
  const root = document.documentElement;

  // En-tête qui se resserre et barre de progression de lecture.
  const onScroll = () => {
    root.classList.toggle('scrolled', scrollY > 40);
    root.style.setProperty('--y', Math.min(scrollY, 900));
    root.style.setProperty('--read', scrollY / Math.max(1, root.scrollHeight - innerHeight));
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Lumière qui suit la souris sur les cartes (les listes dynamiques sont incluses).
  addEventListener('pointermove', e => {
    const card = e.target.closest?.('.index li, .tarifs li, button.slot, #stats a, .member');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
  if (calm) return;

  // Apparition en cascade des cartes.
  const io = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), { threshold: .1 });
  const watch = () => $$('.index li, .tarifs li, .steps li, .member, .cta > *').forEach((el, i) => {
    if (el.classList.contains('fx')) return;
    el.classList.add('fx'); el.style.transitionDelay = `${(i % 4) * 90}ms`; io.observe(el);
  });
  watch();
  const team = document.querySelector('#team, #expertises .index');
  if (team) new MutationObserver(watch).observe(team, { childList: true });

  // Compteurs du tableau de bord.
  const stats = document.querySelector('#stats');
  if (stats) new MutationObserver(() => stats.querySelectorAll('strong').forEach(n => {
    const end = Number(n.textContent), start = performance.now();
    const step = t => { const k = Math.min(1, (t - start) / 900); n.textContent = Math.round(end * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    if (end > 0) requestAnimationFrame(step);
  })).observe(stats, { childList: true });
})();
// Finitions : page active dans le menu public et bouton de retour en haut.
(() => {
  const page = location.pathname.split('/').pop();
  for (const a of document.querySelectorAll('.top nav a:not(.btn)')) if (page && a.getAttribute('href') === page) a.setAttribute('aria-current', 'page');
  const up = Object.assign(document.createElement('button'), { type: 'button', className: 'up', textContent: '↑' });
  up.setAttribute('aria-label', 'Revenir en haut de la page');
  up.onclick = () => scrollTo({ top: 0 });
  document.body.append(up);
  const show = () => up.classList.toggle('on', scrollY > 500);
  addEventListener('scroll', show, { passive: true }); show();
})();
for (const n of document.querySelectorAll('[data-year]')) n.textContent = new Date().getFullYear();
