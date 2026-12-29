'use strict';
(() => {
  window.KX = window.KX || {};
  const $ = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];

  // Grouped by term in first-seen order.
  const MODULES = [
    { code: 'cs.prob', name: 'probability', term: "michaelmas '25" },
    { code: 'cs.dm', name: 'discrete maths', term: "michaelmas '25" },
    { code: 'cs.fp', name: 'functional programming', term: "michaelmas '25" },
    { code: 'phil.gen', name: 'general philosophy', term: "michaelmas '25" },
    { code: 'phil.logic', name: 'intro to logic', term: "michaelmas '25" },
    { code: 'cs.daa', name: 'design & analysis of algorithms', term: "hilary '26" },
    { code: 'cs.ip', name: 'imperative programming', term: "hilary '26" },
    { code: 'phil.ptlp', name: 'philosophical topics in logic and probability', term: "hilary '26" },
    { code: 'cs.ips', name: 'intro to proof systems', term: "trinity '26" },
    { code: 'phil.turing', name: 'alan turing on computability and intelligence', term: "trinity '26" },
    { code: 'cs.mc', name: 'models of computation', term: "michaelmas '26" },
    { code: 'cs.la', name: 'linear algebra', term: "michaelmas '26" },
    { code: 'phil.kr', name: 'knowledge & reality', term: "michaelmas '26" },
    { code: 'A8', name: 'probability', term: "michaelmas '26" },
    { code: 'cs.ads', name: 'algorithms & data structures', term: "hilary '27" },
    { code: 'cs.cm', name: 'continuous maths', term: "hilary '27" },
    { code: 'cs.gds', name: 'group design practical', term: "trinity '27" }
  ];

  const smallReading = matchMedia('(max-width:620px), (max-height:570px) and (orientation:landscape)');
  KX.mobileGroup = heading => {
    const label = heading.textContent;
    const button = document.createElement('button');
    button.className = 'group-toggle';
    button.textContent = label;
    button.setAttribute('aria-expanded', 'false');
    button.onclick = () => button.setAttribute('aria-expanded', button.getAttribute('aria-expanded') !== 'true');
    function update() {
      heading.replaceChildren(smallReading.matches ? button : label);
    }
    smallReading.addEventListener('change', update);
    update();
  };
  all('.module-heading').forEach(KX.mobileGroup);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let transition, entered = false;
  function dissolve(effect, update) {
    if (!document.startViewTransition || reducedMotion.matches) {
      update();
      return;
    }
    transition?.skipTransition();
    const root = document.documentElement;
    root.dataset.change = effect;
    const next = document.startViewTransition(update);
    transition = next;
    next.ready.catch(error => {
      if (error.name !== 'AbortError') throw error;
    });
    next.finished.finally(() => {
      if (transition === next) {
        delete root.dataset.change;
        transition = null;
      }
    });
  }
  KX.crossfade = update => dissolve('read', update);

  const alias = value => ({ about: 'home', ink: 'home', fractal: 'fractals' })[value] || value;
  function show() {
    if (location.hash === '#ink') {
      window.history.replaceState(null, '', '#home');
    }
    const id = alias(location.hash.slice(1).split('/')[0]);
    if (id === 'games') {
      location.replace('games/' + location.hash);
      return;
    }
    const entering = !entered;
    entered = true;
    KX.arcana.open(id, MODULES, entering);
    if (id !== 'fractals') KX.astral.stop();
  }

  let navigation = 0;
  window.addEventListener('hashchange', async () => {
    const request = ++navigation;
    const from = $('#arcana').dataset.card;
    const to = alias(location.hash.slice(1).split('/')[0]) || 'home';
    const dialog = document.querySelector('dialog[open]');
    const reading = from && from !== to && to !== 'fractals' && !dialog;
    const project = from === 'projects' && to === from && !dialog;
    if (reading && KX.arcana.usesFlight(from, to)) {
      // Card flights keep both scenes live, including during a reversal.
      transition?.skipTransition();
      show();
      return;
    }
    if (!reading && !project) { show(); return; }
    const currentRequest = () => request === navigation;
    if (reading && !reducedMotion.matches) await KX.arcana.closeCaption();
    if (currentRequest()) KX.crossfade(() => { if (currentRequest()) show(); });
  });
  show();
})();
