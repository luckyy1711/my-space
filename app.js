/* ============================================================
   MY SPACE — app.js
   Edit the PROJECTS array below to add/remove projects.
   ============================================================ */

/* ------------------------------------------------------------
   PROJECTS
   Add a project by copying a block. Fields:
     id       — unique string
     name     — display title
     desc     — one/two line description
     category — must match a filter (or create new)
     url      — where the card links to
     status   — 'active' | 'wip' | 'archived'
     icon     — 1–3 chars shown in the square
     featured — optional true → spans 2 columns
     tall     — optional true → spans 2 rows
     image    — optional URL to a preview image
   ------------------------------------------------------------ */
const PROJECTS = [
  {
    id: 'workout',
    name: 'TRAINING LOG',
    desc: 'A personal workout tracker for sessions, sets, rest timers, and progress.',
    category: 'Productivity',
    url: './Projects/workout/index.html',
    status: 'active',
    icon: 'TL',
  },
  {
    id: 'lock-in',
    name: 'LOCK IN',
    desc: 'Personal daily habit tracker and productivity system.',
    category: 'Productivity',
    url: './Projects/lock-in/index.html', // Local project page inside this repository
    status: 'active',
    icon: 'LI',
    featured: true,
  },
  {
    id: 'paintroom',
    name: 'PAINTROOM',
    desc: 'A browser-based drawing studio with a personal gallery.',
    category: 'Creative',
    url: './Projects/paintroom/index.html',
    status: 'active',
    icon: 'PR',
  },
  {
    id: 'reading-log',
    name: 'Reading Log',
    desc: 'A quiet ledger of everything read, quoted, and abandoned.',
    category: 'Writing',
    url: 'https://example.com/reading',
    status: 'active',
    icon: 'RL',
  },
  {
    id: 'signal',
    name: 'Signal',
    desc: 'A minimal RSS reader for slow mornings.',
    category: 'Tools',
    url: 'https://example.com/signal',
    status: 'wip',
    icon: 'SG',
  },
  {
    id: 'atlas',
    name: 'Atlas',
    desc: 'A tiny map of every city I have walked through.',
    category: 'Experiments',
    url: 'https://example.com/atlas',
    status: 'wip',
    icon: 'AT',
    tall: true,
  },
  {
    id: 'night-notes',
    name: 'Night Notes',
    desc: 'A journal that only opens after midnight.',
    category: 'Writing',
    url: 'https://example.com/night-notes',
    status: 'active',
    icon: 'NN',
  },
  {
    id: 'archive',
    name: 'The Archive',
    desc: 'Every side project I have ever shipped, in one cold room.',
    category: 'Archived',
    url: 'https://example.com/archive',
    status: 'archived',
    icon: 'AR',
  },
];

/* ============================================================
   STATE
   ============================================================ */
const state = {
  query: '',
  category: 'All',
};

/* ============================================================
   DOM
   ============================================================ */
const $grid      = document.getElementById('grid');
const $filters   = document.getElementById('filters');
const $search    = document.getElementById('search');
const $empty     = document.getElementById('empty');
const $clear     = document.getElementById('clear-filters');
const $count     = document.getElementById('count-label');
const $hint      = document.getElementById('hint-label');
const $factCount = document.getElementById('fact-count');
const $factCats  = document.getElementById('fact-cats');
const $year      = document.getElementById('year');
const $navToggle = document.getElementById('nav-toggle');
const $mobileMenu= document.getElementById('mobile-menu');

/* ============================================================
   HELPERS
   ============================================================ */
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

const ARROW_SVG = `
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M3 9 9 3M4 3h5v5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

/* ============================================================
   CATEGORIES
   ============================================================ */
function getCategories() {
  const set = new Set(PROJECTS.map(p => p.category));
  return ['All', ...Array.from(set).sort()];
}

function renderFilters() {
  const cats = getCategories();
  $filters.innerHTML = cats.map(cat => `
    <button
      class="chip ${cat === state.category ? 'active' : ''}"
      data-cat="${esc(cat)}"
      role="tab"
      aria-selected="${cat === state.category}"
    >${esc(cat)}</button>
  `).join('');
}

/* ============================================================
   CARD TEMPLATE
   ============================================================ */
function cardHTML(p) {
  const classes = ['card'];
  if (p.featured) classes.push('feature');
  if (p.tall) classes.push('tall');

  const media = p.image
    ? `<div class="card-media"><img src="${esc(p.image)}" alt="" loading="lazy" /></div>`
    : '';

  return `
    <article class="${classes.join(' ')}" data-id="${esc(p.id)}">
      ${media}
      <div class="card-top">
        <div class="card-icon" aria-hidden="true">${esc(p.icon || p.name.slice(0,2).toUpperCase())}</div>
        <span class="card-status" data-status="${esc(p.status)}">
          <span class="s-dot" aria-hidden="true"></span>
          ${esc(p.status)}
        </span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(p.name)}</h3>
        <p class="card-desc">${esc(p.desc)}</p>
        <div class="card-foot">
          <span class="card-cat">${esc(p.category)}</span>
          <span class="card-open">Open ${ARROW_SVG}</span>
        </div>
      </div>
      <a class="card-link" href="${esc(p.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(p.name)}"></a>
    </article>
  `;
}

/* ============================================================
   FILTER + SEARCH
   ============================================================ */
function matches(p) {
  if (state.category !== 'All' && p.category !== state.category) return false;
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  return (
    p.name.toLowerCase().includes(q) ||
    p.desc.toLowerCase().includes(q) ||
    p.category.toLowerCase().includes(q) ||
    p.status.toLowerCase().includes(q)
  );
}

function renderGrid({ animate = true } = {}) {
  const list = PROJECTS.filter(matches);

  // update count + hint
  $count.textContent = `${list.length} / ${PROJECTS.length}`;
  const activeBits = [];
  if (state.category !== 'All') activeBits.push(state.category);
  if (state.query.trim()) activeBits.push(`"${state.query.trim()}"`);
  $hint.textContent = activeBits.length ? activeBits.join(' · ') : 'All projects';

  // empty state
  if (list.length === 0) {
    $grid.innerHTML = '';
    $empty.hidden = false;
    return;
  }
  $empty.hidden = true;

  // fade out existing cards, then swap
  const existing = $grid.querySelectorAll('.card');
  if (animate && existing.length) {
    existing.forEach(c => c.classList.add('leaving'));
    setTimeout(() => {
      $grid.innerHTML = list.map(cardHTML).join('');
      animateCardsIn();
    }, 220);
  } else {
    $grid.innerHTML = list.map(cardHTML).join('');
    if (animate) animateCardsIn();
  }
}

function animateCardsIn() {
  const cards = $grid.querySelectorAll('.card');
  cards.forEach((card, i) => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(12px)';
    card.style.filter = 'blur(4px)';
    // stagger
    const delay = Math.min(i * 55, 400);
    setTimeout(() => {
      card.style.transition =
        'opacity .6s cubic-bezier(.16,1,.3,1), transform .6s cubic-bezier(.16,1,.3,1), filter .6s cubic-bezier(.16,1,.3,1), border-color .4s, background .4s, box-shadow .4s';
      card.style.opacity = '1';
      card.style.transform = 'none';
      card.style.filter = 'blur(0)';
    }, delay);
  });
}

/* ============================================================
   EVENTS
   ============================================================ */
$filters.addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  state.category = btn.dataset.cat;
  renderFilters();
  renderGrid();
});

let searchTimer;
$search.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  const val = e.target.value;
  searchTimer = setTimeout(() => {
    state.query = val;
    renderGrid();
  }, 120);
});

$clear.addEventListener('click', () => {
  state.query = '';
  state.category = 'All';
  $search.value = '';
  renderFilters();
  renderGrid();
});

// keyboard shortcut: "/" focuses search
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== $search) {
    e.preventDefault();
    $search.focus();
    $search.select();
  }
  if (e.key === 'Escape' && document.activeElement === $search) {
    $search.blur();
  }
});

/* mobile menu */
$navToggle.addEventListener('click', () => {
  const open = $navToggle.getAttribute('aria-expanded') === 'true';
  $navToggle.setAttribute('aria-expanded', String(!open));
  $mobileMenu.hidden = open;
});
$mobileMenu.querySelectorAll('a').forEach(a => {
  a.addEventListener('click', () => {
    $navToggle.setAttribute('aria-expanded', 'false');
    $mobileMenu.hidden = true;
  });
});

/* ============================================================
   ENTRANCE REVEAL
   ============================================================ */
function initReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach(el => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  els.forEach(el => io.observe(el));
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  // stagger hero reveals
  document.querySelectorAll('.hero .reveal').forEach((el, i) => {
    el.style.transitionDelay = `${i * 90}ms`;
  });

  // facts
  $factCount.textContent = String(PROJECTS.length).padStart(2, '0');
  $factCats.textContent  = String(getCategories().length - 1).padStart(2, '0');
  $year.textContent      = new Date().getFullYear();

  renderFilters();
  renderGrid({ animate: false });
  initReveal();

  // cards present on first paint — reveal them
  requestAnimationFrame(() => {
    animateCardsIn();
  });
}

init();