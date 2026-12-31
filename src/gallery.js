'use strict';
const data = window.WEDDING || window.WEDDING_HOME;
const byId = (id) => document.getElementById(id);
const icons = {
  search:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4 4"/></svg>',
  events:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-11 4h6m-6 3h3"/></svg>',
  all:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3"/><path d="m5 17 4-4 3 3 4-5 4 5"/></svg>',
  videos:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>',
  people:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="3"/><path d="M4 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m4 0v-2a4 4 0 0 0-3-3.88M16 5.12a3 3 0 0 1 0 5.76"/></svg>',
  favorites:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 8.6c0 4.2-8.7 9.2-8.7 9.2S3.3 12.8 3.3 8.6A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 8.7 1.6Z"/></svg>',
  play:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7z"/></svg>',
  close:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  previous:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>',
  next:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>',
};
byId('open-search').innerHTML = icons.search;
byId('search-symbol').innerHTML = icons.search;
for (const [id,icon] of [['viewer-close','close'],['viewer-prev','previous'],['viewer-next','next'],
  ['wall-prev','previous'],['wall-next','next']]) byId(id).innerHTML = icons[icon];
if (!data) {
  byId('section-note').textContent = 'The gallery collection could not be loaded. Original files are in the Media folder.';
} else {
  startGallery();
}

function startGallery() {
  let items = data.items;
  const released = Boolean(data.release);
  const externalAssets = {...data.assetUrls};
  const remoteDownloads = {...data.downloadLinks};
  let ready = Boolean(window.WEDDING);
  let loading;
  const phoneQuery = '(max-width: 650px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)';
  const phone = matchMedia(phoneQuery);
  const batch = () => phone.matches ? 42 : 72;
  const peopleBatch = () => phone.matches ? 18 : 36;
  const itemById = new Map(items.map(item => [item.id, item]));
  const events = new Map(data.events.map(event => [event.id, event]));
  const people = new Map(data.people.map(person => [person.id, person]));
  const fmt = new Intl.NumberFormat();
  const section = byId('gallery'), content = byId('content'), search = byId('search');
  const viewer = byId('viewer');
  const nav = [
    ['events','Moments'],['all','All media'],['videos','Videos'],['people','People'],['favorites','Favorites'],
  ];
  // Each ceremony hangs from the headline in the top bar, and is lettered on its photo.
  const ceremonies = {
    portraits:['शृंगार','Getting ready'], morning:['पूजा','Morning rituals'], arrivals:['स्वागत','Arrivals'],
    garlands:['वरमाला','Garlands'], rituals:['सप्तपदी','Wedding rituals'], stage:['धमाल','On stage'],
    groups:['कुटुंब','Family'], couple:['जोडी','The couple'], candids:['क्षण','Candids'],
  };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const precise = matchMedia('(hover:hover) and (pointer:fine)');
  const glide = 'cubic-bezier(.22,.8,.2,1)';
  const connection = navigator.connection;
  const lean = Boolean(connection?.saveData) || /2g/.test(connection?.effectiveType || '');
  const storeKey = 'motu-wedding-gallery-v1';
  let saved = {favorites:[], names:{}};
  try { saved = {...saved, ...JSON.parse(localStorage.getItem(storeKey) || '{}')}; } catch {}
  const favorite = new Set(saved.favorites);
  const names = {...saved.names};
  let nameAliases = {};
  function migrateNames() {
    for (const [former, surviving] of Object.entries(nameAliases)) {
      if (!names[surviving] && names[former]) names[surviving] = names[former];
    }
  }
  function updateCatalog(catalog) {
    items = catalog.items;
    Object.assign(externalAssets, catalog.assetUrls);
    Object.assign(remoteDownloads, catalog.downloadLinks);
    for (const item of items) itemById.set(item.id,item);
    for (const person of catalog.people) people.set(person.id,person);
    for (const id of favorite) if (!itemById.has(id)) favorite.delete(id);
    nameAliases = catalog.peopleAliases || {};
    migrateNames();
  }
  if (ready) updateCatalog(data);

  function loadCatalog() {
    if (loading) return loading;
    const script = document.createElement('script');
    script.src = 'collection.js';
    script.fetchPriority = 'high';
    loading = new Promise((resolve,reject) => {
      const fail = () => {
        script.remove();
        loading = null;
        reject(new Error('The gallery catalog could not be loaded.'));
      };
      script.onload = () => {
        if (!window.WEDDING) return fail();
        updateCatalog(window.WEDDING);
        ready = true;
        releaseEarly();
        resolve();
      };
      script.onerror = fail;
    });
    document.head.append(script);
    return loading;
  }
  const persist = () => {
    try { localStorage.setItem(storeKey, JSON.stringify({favorites:[...favorite], names})); } catch {}
  };
  let state = {view:'events', key:'', limit:batch(), together:false};
  let shownPeople = 0;
  let filtered = [], stack = [], current = 0, previousFocus;
  let slideshow = false, playing = false, slideTimer;
  let detailTimer;
  const slideLength = 4200;

  const personName = (person) => names[person.id] || person.name;
  const marathiRole = (person) => ({bride:'वधू',groom:'वर'})[person?.role] || '';
  const count = (n, singular, plural = singular + 's') => `${fmt.format(n)} ${n === 1 ? singular : plural}`;
  const mediaCount = (photos, videos) => [photos && count(photos,'photo'), videos && count(videos,'video')].filter(Boolean).join(' · ');
  const url = (path) => {
    const target = externalAssets[path] || path;
    if (target.startsWith('https://')) return target;
    return target.split('/').map(encodeURIComponent).join('/');
  };
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const clipTime = (seconds) => `${Math.floor(seconds/60)}:${('0'+Math.floor(seconds%60)).slice(-2)}`;

  byId('wedding-date').textContent = data.dateLabel;
  byId('hero-count').textContent = mediaCount(data.photos, data.videos);
  byId('foot-count').textContent = mediaCount(data.photos, data.videos);
  byId('hero-image').alt = data.hero.alt;
  document.documentElement.style.setProperty('--cover-position', data.hero.position || '50% 50%');

  function go(view, key = '', scroll = false) {
    state = {view, key, limit:batch(), together:false};
    shownPeople = 0;
    search.value = '';
    render();
    if (scroll) section.scrollIntoView({block:'start',behavior:'instant'});
  }

  const warmCatalog = () => { if (!ready) loadCatalog().catch(()=>{}); };
  setTimeout(releaseEarly,6000);
  if (!lean) {
    byId('hero-image').decode().then(() => {
      if (!document.hidden) {
        if ('requestIdleCallback' in window) requestIdleCallback(warmCatalog);
        else setTimeout(warmCatalog,250);
      }
    }).catch(()=>{});
  }
  const readyCatalog = button => {
    button.addEventListener('pointerdown',warmCatalog,{once:true,passive:true});
    button.addEventListener('focus',warmCatalog,{once:true});
  };
  const tabs = byId('gallery-tabs');
  for (const [id, label] of nav) {
    const button = make('button');
    button.type = 'button';
    button.dataset.view = id;
    button.innerHTML = icons[id];
    button.append(make('span','',label));
    if (id !== 'events') readyCatalog(button);
    button.addEventListener('click', () => go(id,'',true));
    tabs.append(button);
  }
  const rekha = byId('rekha');
  data.events.forEach((event,index) => {
    const [marathi, english] = ceremonies[event.id] || [];
    if (!marathi) return;
    const button = make('button','rekha-word'), word = make('span','rekha-marathi',marathi);
    button.type = 'button';
    button.dataset.event = event.id;
    button.style.setProperty('--order',index);
    button.setAttribute('aria-label',`${marathi}, ${event.title}`);
    word.lang = 'mr';
    button.append(word,make('small','',english));
    readyCatalog(button);
    button.addEventListener('click', () => go('event',event.id,true));
    const pearls = make('span','pearls');
    pearls.setAttribute('aria-hidden','true');
    pearls.style.setProperty('--order',index);
    rekha.append(button,pearls);
  });
  byId('open-search').addEventListener('click', () => {
    section.scrollIntoView({block:'start',behavior:'instant'});
    search.focus({preventScroll:true});
  });
  byId('back').addEventListener('click', () => go(state.view === 'person' ? 'people' : 'events', '', true));
  search.addEventListener('input', () => { state.limit = batch(); render(); });
  byId('sort').addEventListener('change', () => { state.limit = batch(); render(); });
  function showMore() {
    if (state.view === 'people' && !search.value.trim()) {
      appendPeople();
    } else {
      state.limit += batch();
      renderMedia(true);
    }
  }
  byId('more').addEventListener('click', showMore);
  // Keep the photos coming while a guest scrolls. The button stays for keyboards and older browsers.
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && content.querySelector('.media-grid')) showMore();
  },{rootMargin:'500px'}).observe(byId('more-panel'));

  const indicator = tabs.querySelector('.tab-indicator');
  function placeIndicator() {
    const selected = tabs.querySelector('[aria-current]');
    if (!selected?.offsetWidth) return;
    indicator.style.setProperty('--tab-width', selected.offsetWidth + 'px');
    indicator.style.setProperty('--tab-left', selected.offsetLeft + 'px');
    indicator.classList.add('ready');
  }
  new ResizeObserver(placeIndicator).observe(tabs);
  document.fonts?.ready.then(placeIndicator);

  function animateCards(cards) {
    if (reduceMotion.matches) return;
    cards.slice(0, phone.matches ? 8 : 14).forEach((card, index) => card.animate(
      [{opacity:.4, transform:'translateY(18px) scale(.985)'},{opacity:1, transform:'none'}],
      {duration:420, delay:index*24, easing:glide, fill:'backwards'},
    ));
  }
  function header(title, note, marathi = '') {
    const nativeTitle = byId('section-marathi');
    nativeTitle.textContent = marathi;
    nativeTitle.hidden = !marathi;
    const heading = byId('section-title');
    if (heading.textContent !== title && !reduceMotion.matches) heading.parentElement.animate(
      [{opacity:0,transform:'translateY(14px)',filter:'blur(3px)'},{opacity:1,transform:'none',filter:'none'}],
      {duration:460,easing:glide},
    );
    heading.textContent = title;
    byId('section-note').textContent = note;
  }
  function image(src, alt, lazy = true, priority = 'auto') {
    const img = make('img');
    img.alt = alt;
    img.decoding = 'async';
    if (lazy) img.loading = 'lazy';
    img.fetchPriority = priority;
    img.src = url(src);
    return img;
  }
  const pendingPictures = new WeakMap();
  // Pictures on screen load at once. The next screenful waits for those and for the catalog, so it never slows them.
  const early = [];
  let urgent = 0, held = !ready;
  function loadPicture(picture, visible) {
    const load = pendingPictures.get(picture);
    if (!load) return;
    pendingPictures.delete(picture);
    onScreen.unobserve(picture);
    nearby.unobserve(picture);
    const img = picture.querySelector('img');
    if (visible) {
      urgent++;
      const settle = () => { urgent--; loadEarly(); };
      img.addEventListener('load',settle,{once:true});
      img.addEventListener('error',settle,{once:true});
    }
    load(visible);
  }
  function loadEarly() {
    if (held || urgent > 0) return;
    for (const picture of early.splice(0)) if (picture.isConnected) loadPicture(picture,false);
  }
  function releaseEarly() { held = false; loadEarly(); }
  const watchPictures = (rootMargin, found) => 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) found(entry.target);
    loadEarly();
  },{rootMargin}) : null;
  const onScreen = watchPictures('48px',picture => loadPicture(picture,true));
  const nearby = watchPictures(lean ? '64px' : phone.matches ? '720px' : '900px',picture => { nearby.unobserve(picture); early.push(picture); });
  const lowSource = src => phone.matches ? src.replace(/^thumbs\//,'grid/') : src;
  const detailSource = src => {
    const path = src.replace(/^thumbs\//,'view/');
    return released && !externalAssets[path] ? '' : url(path);
  };

  function thumbnail(src, {lazy = true, media = phoneQuery, large = false} = {}) {
    const picture = make('picture');
    const compact = make('source');
    const img = make('img');
    img.alt = '';
    img.decoding = 'async';
    compact.media = media;
    picture.append(compact,img);
    const load = (visible = false) => {
      img.fetchPriority = visible ? 'high' : 'low';
      if (lazy && !reduceMotion.matches) img.addEventListener('load',() => img.animate(
        [{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'}),{once:true});
      if (large) img.addEventListener('load',() => sharpen(picture,src),{once:true});
      compact.srcset = url(src.replace(/^thumbs\//,'grid/'));
      img.src = url(src);
    };
    if (lazy && onScreen) {
      pendingPictures.set(picture,load);
      onScreen.observe(picture);
      nearby.observe(picture);
    } else {
      load();
    }
    return picture;
  }
  // Thumbnails are 352px wide. Prints shown larger than that get the detailed file once the small one is up.
  function sharpen(picture, src) {
    const detail = detailSource(src);
    if (lean || !detail || picture.clientWidth < 240) return;
    if (held || urgent > 0) { setTimeout(() => { if (picture.isConnected) sharpen(picture,src); },250); return; }
    const full = new Image();
    full.fetchPriority = 'low';
    full.src = detail;
    full.decode().then(() => {
      picture.querySelector('source')?.remove();
      picture.querySelector('img').src = detail;
    }).catch(()=>{});
  }

  function eventCard(event) {
    const card = make('button','event-card');
    card.type = 'button';
    const photo = make('span','event-image');
    photo.append(thumbnail(event.cover,{large:true}));
    if (event.position) photo.style.setProperty('--position',event.position);
    if (ceremonies[event.id]) {
      const name = make('span','event-marathi lettering',ceremonies[event.id][0]);
      name.lang = 'mr';
      photo.append(name);
    }
    const info = make('span','event-info');
    info.append(make('strong','',event.title), make('small','',mediaCount(event.photos,event.videos)));
    card.append(photo, info);
    card.addEventListener('click', () => go('event',event.id,true));
    return card;
  }
  function personCard(person) {
    const card = make('button','person-card');
    card.type = 'button';
    const photo = make('span','person-portrait');
    photo.append(image(person.cover,''));
    card.append(photo, make('strong','',personName(person)),make('small','',mediaCount(person.photos,person.videos)));
    card.addEventListener('click', () => go('person',person.id,true));
    return card;
  }
  const couple = () => Array.from(people.values()).filter(person => person.role);
  const otherPeople = () => Array.from(people.values()).filter(person => !person.role).sort(
    (a,b) => Number(a.coverClarity === 'soft') - Number(b.coverClarity === 'soft'),
  );
  function featuredAlbum(person) {
    const card = make('button','featured-album');
    card.type = 'button';
    card.style.setProperty('--position', person.portrait ? '50% 33%' : person.position || 'center');
    const photo = person.portrait ? image(person.portrait,'') : thumbnail(person.feature,{large:true});
    const panel = make('span','featured-caption');
    const name = make('strong','',personName(person));
    const meta = make('small','',mediaCount(person.photos,person.videos));
    const label = make('span','featured-marathi lettering',marathiRole(person));
    label.lang = 'mr';
    panel.append(label,name,meta);
    card.append(photo,panel);
    card.addEventListener('click', () => go('person',person.id,true));
    return card;
  }
  function appendPeople() {
    const grid = content.querySelector('.people-grid');
    const guests = otherPeople();
    const cards = guests.slice(shownPeople, shownPeople + peopleBatch()).map(personCard);
    grid.append(...cards);
    animateCards(cards);
    shownPeople += cards.length;
    const remaining = guests.length - shownPeople;
    byId('more-panel').hidden = remaining === 0;
    byId('more').textContent = `Show more people · ${fmt.format(remaining)} left`;
  }
  const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
  const timeOf = item => item.date ? clock.format(new Date(item.date)) : '';
  function markSaved(card, item) {
    const selected = favorite.has(item.id);
    let badge = card.querySelector('.saved-badge');
    if (selected && !badge) {
      badge = make('span','saved-badge');
      badge.innerHTML = icons.favorites;
      card.querySelector('.media-tile').append(badge);
    } else if (!selected) {
      badge?.remove();
    }
  }
  function mediaCard(item, index) {
    const card = make('button','media-card');
    card.type = 'button';
    card.dataset.id = item.id;
    card.dataset.cursor = item.video ? 'Play' : 'Open';
    card.style.setProperty('--ratio',String(item.ratio || 1.5));
    card.setAttribute('aria-label',`Open ${item.video ? 'video' : 'photo'} ${item.name}`);
    const tile = make('span','media-tile');
    tile.append(thumbnail(item.thumb));
    if (item.video) {
      const badge = make('span','video-badge');
      badge.innerHTML = icons.play;
      badge.append(document.createTextNode(clipTime(item.duration)));
      tile.append(badge);
      addHoverPreview(card,tile,item);
    } else {
      // A press starts the detailed file before the tap has finished.
      card.addEventListener('pointerdown', () => warm(item,'high'),{passive:true});
    }
    const time = timeOf(item);
    if (time) tile.append(make('span','tile-time',time));
    card.append(tile);
    markSaved(card,item);
    card.addEventListener('click', () => openViewer(index,filtered,{source:card}));
    return card;
  }
  function addHoverPreview(card, tile, item) {
    let timer, preview;
    card.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || !precise.matches || reduceMotion.matches || lean) return;
      timer = setTimeout(() => {
        preview = make('video','tile-preview');
        preview.muted = preview.loop = preview.playsInline = true;
        preview.src = url(item.play.replace(/^clips\//,'phones/'));
        preview.addEventListener('playing',() => preview?.classList.add('ready'),{once:true});
        tile.append(preview);
        preview.play().catch(()=>{});
      },260);
    });
    const stop = () => {
      clearTimeout(timer);
      if (!preview) return;
      preview.pause();
      preview.removeAttribute('src');
      preview.load();
      preview.remove();
      preview = undefined;
    };
    card.addEventListener('pointerleave',stop);
    card.addEventListener('click',stop);
  }
  /* Montages, cut from the wedding's own photos and clips. They play in the same viewer. */
  function showFilms() {
    const films = data.films || [];
    if (!films.length) return;
    byId('films').hidden = false;
    byId('film-row').append(...films.map((film,index) => {
      const card = make('button','film-card');
      card.type = 'button';
      card.dataset.id = film.id;
      card.dataset.cursor = 'Play';
      card.style.setProperty('--ratio',film.ratio);
      card.setAttribute('aria-label',`Play ${film.title}, ${clipTime(film.duration)}`);
      const poster = image(detailSource(film.thumb),'');
      const name = make('strong','lettering',film.marathi), badge = make('span','film-badge');
      name.lang = 'mr';
      badge.innerHTML = icons.play;
      badge.append(document.createTextNode(clipTime(film.duration)));
      card.append(poster,badge,name,make('small','',film.title));
      card.addEventListener('click', () => openViewer(index,films,{source:card}));
      return card;
    }));
  }
  function empty(text) { content.append(make('p','empty',text)); }

  function render() {
    const term = search.value.trim().toLowerCase();
    const titleView = state.view === 'event' ? 'events' : state.view === 'person' ? 'people' : state.view;
    for (const button of tabs.querySelectorAll('button')) {
      if (button.dataset.view === titleView) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    for (const button of rekha.querySelectorAll('.rekha-word')) {
      if (state.view === 'event' && !term && button.dataset.event === state.key) {
        button.setAttribute('aria-current','page');
        rekha.scrollTo({left:button.offsetLeft - (rekha.clientWidth - button.offsetWidth) / 2,behavior:reduceMotion.matches ? 'instant' : 'smooth'});
      } else button.removeAttribute('aria-current');
    }
    placeIndicator();
    byId('back').hidden = !state.key || Boolean(term);
    byId('more-panel').hidden = true;
    byId('sort-wrap').hidden = true;
    for (const picture of content.querySelectorAll('picture')) {
      onScreen?.unobserve(picture);
      nearby?.unobserve(picture);
    }
    early.length = 0;
    content.replaceChildren();
    if (!ready && (term || state.view !== 'events')) {
      header(term ? 'Search results' : events.get(state.key)?.title || nav.find(([id])=>id===state.view)?.[1] || 'Gallery', 'Loading the collection…');
      const pending = make('div','catalog-loading');
      pending.setAttribute('aria-hidden','true');
      content.append(pending);
      loadCatalog().then(() => {
        if (pending.isConnected) render();
      }).catch(() => {
        if (!pending.isConnected) return;
        pending.remove();
        byId('section-note').textContent = 'Could not load the collection.';
        const retry = make('button','secondary','Try again');
        retry.type = 'button';
        retry.addEventListener('click', render);
        content.append(retry);
      });
      return;
    }
    if (term) {
      filtered = items.filter(item=>[
        item.name,item.date,item.model,events.get(item.event)?.title,item.video?'video':'photo',
        ...item.people.flatMap(id=>[personName(people.get(id)),marathiRole(people.get(id))]),
      ].some(s=>s?.toLowerCase().includes(term)));
      header('Search results', count(filtered.length,'item'));
      renderMedia();
      return;
    }
    if (state.view === 'events') {
      header('Wedding moments',count(data.events.length,'collection'),'आठवणी');
      const grid = make('div','event-grid');
      const cards = data.events.map(eventCard);
      grid.append(...cards);
      content.append(grid);
      animateCards(cards);
      return;
    }
    if (state.view === 'people') {
      header('People','Browse the couple’s albums and suggested guest groups.','आप्तेष्ट');
      const featured = make('div','featured-albums');
      featured.setAttribute('role','group');
      featured.setAttribute('aria-label','Bride and groom albums');
      const cards = couple().map(featuredAlbum);
      featured.append(...cards);
      content.append(featured);
      addNameBackup();
      content.append(make('h3','people-title','Wedding guests'), make('div','people-grid'));
      animateCards(cards);
      shownPeople = 0;
      appendPeople();
      return;
    }
    if (state.view === 'event') {
      const event = events.get(state.key);
      filtered = items.filter(item=>item.event === event.id);
      header(event.title,[event.when,mediaCount(event.photos,event.videos)].filter(Boolean).join(' · '),ceremonies[event.id]?.[0]);
    } else if (state.view === 'person') {
      const person = people.get(state.key);
      const matches = new Set(person.items);
      filtered = items.filter(item=>matches.has(item.id) && (!state.together ||
        couple().every(album=>item.people.includes(album.id))));
      const videoCount = filtered.filter(item=>item.video).length;
      header(personName(person), mediaCount(filtered.length-videoCount,videoCount) + (person.role ? '' : ' · Suggested matches'), marathiRole(person));
    } else if (state.view === 'videos') {
      filtered = items.filter(item=>item.video);
      header('Wedding videos',count(filtered.length,'video'),'चलचित्रे');
    } else if (state.view === 'favorites') {
      filtered = items.filter(item=>favorite.has(item.id));
      header('Favorites',count(filtered.length,'saved item'),'आवडते');
    } else {
      filtered = items;
      header('All media',mediaCount(data.photos,data.videos),'संपूर्ण सोहळा');
    }
    renderMedia();
  }

  function renderMedia(append = false) {
    const ordered = byId('sort').value === 'newest' ? filtered.slice().reverse() : filtered;
    byId('sort-wrap').hidden = !ordered.length;
    if (!append) {
      content.replaceChildren();
      if (state.view === 'person' && !search.value.trim()) {
        const person = people.get(state.key);
        showAlbumCover(person,ordered);
        addPersonName();
        if (person.role) addAlbumFilters();
      }
    }
    if (!ordered.length) {
      empty(state.view === 'favorites' && !search.value.trim() ? 'Save a photo or video from its viewer to find it here.' : 'No media matches your search.');
      byId('more-panel').hidden = true;
      return;
    }
    let grid = content.querySelector('.media-grid');
    if (!grid) {
      grid = make('div','media-grid');
      content.append(grid);
    }
    const offset = grid.childElementCount;
    const cards = ordered.slice(offset,state.limit).map((item,index)=>mediaCard(item,index+offset));
    grid.append(...cards);
    animateCards(cards);
    byId('more-panel').hidden = state.limit >= ordered.length;
    byId('more').textContent = `Load more · ${fmt.format(Math.max(0,ordered.length-state.limit))} left`;
  }

  function showAlbumCover(person, sequence) {
    const cover = itemById.get(person.coverItem);
    if (!cover) return;
    const button = make('button','album-cover-button');
    button.type = 'button';
    button.append(image(person.cover,''),make('span','','View cover photo'));
    button.addEventListener('click', () => {
      const index = sequence.findIndex(item=>item.id===cover.id);
      if (index >= 0) openViewer(index,sequence);
      else openViewer(0,[cover]);
    });
    content.append(button);
  }

  function addAlbumFilters() {
    const filters = make('div','album-filters');
    filters.setAttribute('aria-label','Filter this album');
    for (const [label, together] of [['All matches',false],['Together',true]]) {
      const button = make('button','',label);
      button.type = 'button';
      button.setAttribute('aria-pressed',String(state.together === together));
      button.addEventListener('click', () => {
        if (state.together === together) return;
        state.together = together;
        state.limit = batch();
        render();
        content.querySelector('.album-filters [aria-pressed="true"]')?.focus({preventScroll:true});
      });
      filters.append(button);
    }
    content.append(filters);
  }

  function addNameBackup() {
    const tools = make('div','person-tools');
    const backup = make('button','secondary','Export saved names');
    backup.type = 'button';
    backup.disabled = !Object.keys(names).length;
    backup.addEventListener('click', () => {
      const file = new Blob([JSON.stringify({schema:1, names}, null, 2)],{type:'application/json'});
      const href = URL.createObjectURL(file);
      const link = make('a');
      link.href = href;
      link.download = 'wedding-people-names.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(href),1000);
    });
    const restore = make('button','secondary','Import saved names');
    restore.type = 'button';
    const input = make('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    const status = make('span');
    status.setAttribute('role','status');
    restore.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 100_000) throw new Error();
        const imported = JSON.parse(await file.text());
        if (imported.schema !== 1 || !imported.names || Array.isArray(imported.names) ||
            typeof imported.names !== 'object') throw new Error();
        const entries = Object.entries(imported.names);
        if (entries.some(([id,name]) => !/^p\d+$/.test(id) || typeof name !== 'string' ||
            !name.trim() || name.length > 60)) throw new Error();
        for (const [id,name] of entries) if (!names[id]) names[id] = name.trim();
        migrateNames();
        persist();
        render();
        content.querySelector('.person-tools [role="status"]').textContent = 'Saved names imported.';
      } catch {
        status.textContent = 'Choose a wedding gallery names backup.';
        input.value = '';
      }
    });
    tools.append(backup,restore,input,status);
    content.append(tools);
  }

  function addPersonName() {
    const person = people.get(state.key);
    const form = make('form','person-tools');
    const input = make('input');
    input.placeholder = 'Name this person';
    input.setAttribute('aria-label','Name this person');
    input.maxLength = 60;
    input.value = names[person.id] || '';
    const save = make('button','secondary','Save name');
    form.append(input,save);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (input.value.trim()) names[person.id] = input.value.trim();
      else delete names[person.id];
      persist();
      byId('section-title').textContent = personName(person);
    });
    content.append(form);
  }

  /* Viewer: one pane is live, its neighbours are ready before a guest asks for them. */
  const surface = byId('viewer-media');
  const sharp = new Map();
  const peeks = new Map();
  const zoom = {scale:1,x:0,y:0};
  let livePane, liveItem, launch, closing = false;

  function warm(item, priority = 'low') {
    if (!item || item.video || lean && priority === 'low') return;
    let entry = sharp.get(item.id);
    if (entry) return entry;
    const picture = new Image();
    picture.fetchPriority = priority;
    picture.src = detailSource(item.thumb);
    entry = {picture,ready:false};
    entry.done = picture.decode().then(() => { entry.ready = true; return true; }, () => {
      if (sharp.get(item.id) === entry) sharp.delete(item.id);
      return false;
    });
    sharp.set(item.id,entry);
    for (const [id,old] of sharp) {
      if (sharp.size <= 12) break;
      if (old.ready && id !== liveItem?.id) sharp.delete(id);
    }
    return entry;
  }
  // Drop a detail request that a guest has already swiped past.
  function abandon(item) {
    const entry = item && sharp.get(item.id);
    if (!entry || entry.ready) return;
    sharp.delete(item.id);
    entry.picture.removeAttribute('src');
  }
  const neighbour = side => {
    const index = slideshow ? (current + side + stack.length) % stack.length : current + side;
    return index === current ? undefined : stack[index];
  };

  function openViewer(index, sequence = filtered, {play = false, source} = {}) {
    if (!sequence.length || closing) return;
    stack = sequence === filtered && byId('sort').value === 'newest' ?
      sequence.slice().reverse() : sequence.slice();
    current = index;
    slideshow = play;
    playing = play;
    launch = source?.parentElement;
    byId('slideshow-toggle').hidden = !slideshow;
    byId('slide-track').hidden = !slideshow;
    previousFocus = document.activeElement;
    viewer.style.removeProperty('--dim');
    document.body.style.overflow = 'hidden';
    if (!viewer.open) viewer.showModal();
    paintViewer();
    const still = source?.querySelector('img');
    if (still && !reduceMotion.matches) {
      const pane = livePane;
      pane.style.visibility = 'hidden';
      fly(still,still.getBoundingClientRect(),fitted(liveItem)).then(() => { pane.style.visibility = ''; });
    }
    byId(slideshow ? 'slideshow-toggle' : 'viewer-close').focus({preventScroll:true});
  }
  function fitted(item) {
    const box = surface.getBoundingClientRect(), ratio = item.ratio || 1.5;
    const width = Math.min(box.width,box.height * ratio), height = width / ratio;
    return {left:box.left + (box.width - width) / 2,top:box.top + (box.height - height) / 2,width,height};
  }
  function fly(still, from, to, duration = 360) {
    const ghost = make('img','flying-photo');
    ghost.alt = '';
    ghost.decoding = 'sync';
    ghost.src = still.currentSrc || still.src;
    viewer.append(ghost);
    const frame = box => ({left:box.left + 'px',top:box.top + 'px',width:box.width + 'px',height:box.height + 'px'});
    return ghost.animate([frame(from),frame(to)],{duration,easing:'cubic-bezier(.3,.75,.15,1)',fill:'forwards'})
      .finished.catch(()=>{}).then(() => ghost.remove());
  }
  // Send the photo back to its place in the gallery, wherever the guest has browsed to.
  function closeViewer() {
    if (closing || !viewer.open) return;
    const item = liveItem;
    const card = item && launch?.querySelector(`[data-id="${item.id}"]`);
    const still = card?.querySelector('img');
    if (!still || slideshow || reduceMotion.matches) return viewer.close();
    let box = still.getBoundingClientRect();
    if (box.bottom < 80 || box.top > innerHeight - 80) {
      card.scrollIntoView({block:'center',behavior:'instant'});
      box = still.getBoundingClientRect();
    }
    if (!box.width) return viewer.close();
    closing = true;
    const media = livePane.querySelector('img');
    const start = fitted(item);
    const shift = new DOMMatrix(getComputedStyle(livePane).transform);
    const middle = surface.getBoundingClientRect();
    const x = middle.left + middle.width / 2, y = middle.top + middle.height / 2;
    const from = {
      left:x + (start.left - x) * shift.a + shift.e,top:y + (start.top - y) * shift.a + shift.f,
      width:start.width * shift.a,height:start.height * shift.a,
    };
    livePane.style.visibility = 'hidden';
    viewer.classList.add('closing');
    fly(media || still,from,box,300).then(() => { if (viewer.open) viewer.close(); });
  }

  function queueSlide() {
    clearTimeout(slideTimer);
    if (!slideshow) return;
    const control = byId('slideshow-toggle');
    control.textContent = playing ? 'Pause slideshow' : 'Play slideshow';
    const track = byId('slide-track');
    track.replaceChildren();
    for (let index = 0; index < stack.length; index++) {
      const segment = make('span','slide-segment');
      if (index < current) segment.classList.add('done');
      if (index === current) {
        segment.classList.add('current');
        if (playing && !document.hidden) {
          const bar = make('span','slide-bar');
          bar.style.setProperty('--slide-length', slideLength + 'ms');
          segment.append(bar);
        }
      }
      track.append(segment);
    }
    if (!playing || document.hidden) return;
    slideTimer = setTimeout(() => {
      current = (current + 1) % stack.length;
      paintViewer(1);
    },slideLength);
  }
  byId('slideshow-toggle').addEventListener('click', () => {
    playing = !playing;
    queueSlide();
  });
  document.addEventListener('visibilitychange', queueSlide);

  function drawFilmstrip(video) {
    const strip = byId('filmstrip');
    const focused = strip.contains(document.activeElement);
    const start = Math.max(0, Math.min(current - 3, stack.length - 7));
    const stop = Math.min(start + 7, stack.length);
    // Reuse the buttons that stay on screen so stepping never reloads their pictures.
    const kept = new Map([...strip.children].map(button => [button.dataset.key,button]));
    const buttons = [];
    for (let index=start; index<stop; index++) {
      const item = stack[index], numbered = video && item.video;
      const key = `${index}:${item.id}:${numbered}`;
      let button = kept.get(key);
      if (!button) {
        button = make('button','filmthumb');
        button.type = 'button';
        button.dataset.key = key;
        button.setAttribute('aria-label', 'Go to ' + (item.title || item.name));
        if (numbered) button.append(make('span','film-index',fmt.format(index + 1)));
        else button.append(thumbnail(item.thumb,{lazy:false,media:'all'}));
        if (item.video) {
          const mark = make('span','filmplay');
          mark.innerHTML = icons.play;
          button.append(mark);
        }
        button.addEventListener('click', () => step(index-current));
      }
      button.setAttribute('aria-current', index === current ? 'true' : 'false');
      buttons.push(button);
    }
    strip.replaceChildren(...buttons);
    strip.hidden = stack.length < 2;
    if (focused) strip.querySelector('[aria-current="true"]')?.focus({preventScroll:true});
  }

  function makePane(item) {
    const pane = make('div','pane');
    if (item.video) {
      const player = make('video');
      player.playsInline = true;
      player.preload = 'none';
      player.poster = item.film ? detailSource(item.thumb) : url(lowSource(item.thumb));
      pane.append(player);
    } else {
      const entry = sharp.get(item.id);
      const picture = image(entry?.ready ? detailSource(item.thumb) : lowSource(item.thumb),item.name,false,'high');
      picture.decoding = 'sync';
      picture.draggable = false;
      pane.append(picture);
    }
    return pane;
  }
  function releasePane(pane) {
    const player = pane?.querySelector('video');
    if (!player) return;
    player.pause();
    player.controls = false;
    player.removeAttribute('src');
    player.load();
  }
  function startVideo(player, item) {
    const light = url(item.play.replace(/^clips\//,'phones/'));
    const small = phone.matches || lean || connection?.downlink < 8;
    player.controls = true;
    player.preload = 'auto';
    player.src = small ? light : url(item.play);
    // A larger screen on a slow line drops to the light copy instead of buffering.
    if (!small) {
      let patience;
      const settle = () => clearTimeout(patience);
      const waiting = () => {
        settle();
        patience = setTimeout(() => {
          if (!player.isConnected || !player.getAttribute('src')) return;
          const at = player.currentTime, paused = player.paused;
          player.removeEventListener('waiting',waiting);
          player.src = light;
          player.currentTime = at;
          if (!paused) player.play().catch(()=>{});
        },1500);
      };
      player.addEventListener('waiting',waiting);
      for (const calm of ['playing','pause','emptied']) player.addEventListener(calm,settle);
    }
    // The tap that opened the video also starts it. Browsers that refuse still show the controls.
    player.play().catch(()=>{});
  }
  function showDetail(pane, item) {
    const picture = pane.querySelector('img');
    const prepare = () => {
      if (liveItem !== item || !viewer.open) return;
      warm(neighbour(direction));
      warm(neighbour(-direction));
    };
    const direction = lastDirection || 1;
    const known = sharp.get(item.id);
    if (known?.ready) {
      picture.src = known.picture.src;
      prepare();
      return;
    }
    const upgrade = () => {
      if (liveItem !== item) return;
      warm(item,'high')?.done.then(loaded => {
        if (liveItem !== item || !loaded) return;
        picture.src = detailSource(item.thumb);
        prepare();
      });
    };
    if (known) upgrade();
    // Keep the first paint fast and skip the detail request when guests flick past.
    else picture.decode().catch(()=>{}).then(() => { detailTimer = setTimeout(upgrade,phone.matches ? 60 : 0); });
  }

  let lastDirection = 0;
  function paintViewer(direction = 0, from = 0) {
    const item = stack[current];
    if (!item) return;
    clearTimeout(detailTimer);
    lastDirection = direction;
    for (const old of surface.querySelectorAll('.leaving')) old.remove();
    const leaving = livePane, before = liveItem;
    const incoming = peeks.get(direction) || makePane(item);
    for (const pane of peeks.values()) if (pane !== incoming) pane.remove();
    peeks.clear();
    livePane = incoming;
    liveItem = item;
    if (before !== item && before !== neighbour(1) && before !== neighbour(-1)) abandon(before);
    Object.assign(zoom,{scale:1,x:0,y:0});
    surface.classList.remove('zoomed');
    incoming.style.transform = '';
    if (!incoming.isConnected) surface.append(incoming);
    if (item.video) startVideo(incoming.querySelector('video'),item);
    else showDetail(incoming,item);
    if (leaving) {
      leaving.style.transform = '';
      releasePane(leaving);
      if (!direction || reduceMotion.matches) {
        leaving.remove();
      } else {
        leaving.classList.add('leaving');
        const drop = () => leaving.remove();
        if (slideshow) {
          leaving.animate([{opacity:1},{opacity:0}],{duration:800,easing:'ease',fill:'forwards'}).onfinish = drop;
          incoming.animate([{opacity:0},{opacity:1}],{duration:800,easing:'ease'});
        } else {
          const width = surface.clientWidth + 28;
          leaving.animate([{transform:`translateX(${from}px)`},{transform:`translateX(${-direction * width}px)`}],
            {duration:330,easing:glide,fill:'forwards'}).onfinish = drop;
          incoming.animate([{transform:`translateX(${from + direction * width}px)`},{transform:'none'}],
            {duration:330,easing:glide});
        }
      }
    }
    if (slideshow && !reduceMotion.matches) incoming.querySelector('img')?.animate(
      [{transform:'scale(1)'},{transform:`scale(1.06) translate(${current % 2 ? '-' : ''}1%,.6%)`}],
      {duration:slideLength + 800,easing:'linear',fill:'forwards'});

    drawFilmstrip(item.video && phone.matches);
    byId('viewer-position').textContent = `${fmt.format(current+1)} of ${fmt.format(stack.length)}`;
    byId('viewer-event').textContent = item.film && item.title || events.get(item.event)?.title || (item.video ? 'Wedding film' : 'Wedding photo');
    byId('viewer-meta').textContent = [timeOf(item),item.video && clipTime(item.duration),item.film ? item.note : item.name].filter(Boolean).join(' · ');
    setDownload(byId('viewer-original'),item.original,
      item.name,item.video ? 'Get original video' : 'Get full-size JPG');
    setDownload(byId('viewer-raw'),item.raw,'','Get camera RAW');
    byId('viewer-prev').disabled = !slideshow && current === 0;
    byId('viewer-next').disabled = !slideshow && current === stack.length - 1;
    heart.hidden = Boolean(item.film);
    paintFavorite(item);
    queueSlide();
  }
  function setDownload(anchor, source, name, label) {
    const target = released ? remoteDownloads[source] : source;
    anchor.hidden = !target;
    if (!target) {
      anchor.removeAttribute('href');
      return;
    }
    if (released) {
      anchor.href = target;
      anchor.removeAttribute('download');
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = label;
    } else {
      anchor.href = url(source);
      if (name) anchor.download = name;
    }
  }
  const heart = byId('viewer-favorite');
  heart.innerHTML = `<span class="heart">${icons.favorites}</span><span class="heart-label"></span>`;
  function paintFavorite(item) {
    const selected = favorite.has(item.id);
    heart.lastElementChild.textContent = selected ? 'Saved' : 'Save';
    heart.setAttribute('aria-pressed',String(selected));
  }
  // A saved photo gets a pinch of akshata.
  function celebrate() {
    if (reduceMotion.matches) return;
    const mark = heart.firstElementChild;
    mark.animate([{transform:'scale(1)'},{transform:'scale(.72)',offset:.25},{transform:'scale(1.28)',offset:.6},{transform:'none'}],
      {duration:380,easing:'ease-out'});
    for (let index = 0; index < 10; index++) {
      const grain = make('i','grain');
      const angle = index / 10 * Math.PI * 2 + Math.random() * .5, reach = 22 + Math.random() * 16;
      mark.append(grain);
      grain.animate([
        {transform:`translate(-50%,-50%) rotate(${angle}rad) scale(.4)`,opacity:1},
        {transform:`translate(calc(-50% + ${Math.cos(angle) * reach}px),calc(-50% + ${Math.sin(angle) * reach}px)) rotate(${angle + 2}rad)`,opacity:1,offset:.6},
        {transform:`translate(calc(-50% + ${Math.cos(angle) * reach * 1.15}px),calc(-50% + ${Math.sin(angle) * reach + 16}px)) rotate(${angle + 3}rad)`,opacity:0},
      ],{duration:640,easing:'cubic-bezier(.15,.7,.3,1)'}).onfinish = () => grain.remove();
    }
  }
  function step(delta, from = 0) {
    const next = slideshow ? (current + delta + stack.length) % stack.length : current + delta;
    if (delta && next >= 0 && next < stack.length) { current = next; paintViewer(Math.sign(delta),from); }
  }
  byId('viewer-close').addEventListener('click', closeViewer);
  byId('viewer-prev').addEventListener('click', () => step(-1));
  byId('viewer-next').addEventListener('click', () => step(1));
  heart.addEventListener('click', () => {
    const item = stack[current];
    if (favorite.has(item.id)) favorite.delete(item.id); else { favorite.add(item.id); celebrate(); }
    persist();
    paintFavorite(item);
    const card = content.querySelector(`.media-card[data-id="${item.id}"]`);
    if (card) markSaved(card,item);
  });

  /* Touch and mouse: swipe between photos, pull down to close, pinch or tap to zoom. */
  function placeZoom(animate = false) {
    const picture = livePane?.querySelector('img');
    if (!picture) return;
    const size = fitted(liveItem), box = surface.getBoundingClientRect();
    zoom.scale = Math.max(1,Math.min(5,zoom.scale));
    const spareX = Math.max(0,(size.width * zoom.scale - box.width) / 2);
    const spareY = Math.max(0,(size.height * zoom.scale - box.height) / 2);
    zoom.x = Math.max(-spareX,Math.min(spareX,zoom.x));
    zoom.y = Math.max(-spareY,Math.min(spareY,zoom.y));
    picture.style.transition = animate && !reduceMotion.matches ? `transform .32s ${glide}` : 'none';
    picture.style.transform = zoom.scale === 1 ? '' : `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.scale})`;
    surface.classList.toggle('zoomed',zoom.scale > 1);
  }
  function zoomTo(scale, clientX, clientY, animate) {
    const box = surface.getBoundingClientRect();
    const x = clientX - box.left - box.width / 2, y = clientY - box.top - box.height / 2;
    const next = Math.max(1,Math.min(5,scale)), change = next / zoom.scale;
    zoom.x = x - (x - zoom.x) * change;
    zoom.y = y - (y - zoom.y) * change;
    zoom.scale = next;
    placeZoom(animate);
  }
  const fingers = new Map();
  let gesture, lastTap = {time:0,x:0,y:0};
  function peek(side) {
    if (peeks.has(side)) return;
    const item = neighbour(side);
    if (!item) return;
    const pane = makePane(item);
    peeks.set(side,pane);
    surface.append(pane);
  }
  function placeDrag(x) {
    const width = surface.clientWidth + 28;
    livePane.style.transform = `translateX(${x}px)`;
    for (const [side,pane] of peeks) pane.style.transform = `translateX(${x + side * width}px)`;
  }
  function settleDrag(x) {
    const panes = [livePane,...peeks.values()];
    const extras = [...peeks.values()];
    peeks.clear();
    for (const pane of panes) {
      const offset = extras.includes(pane) ? new DOMMatrix(getComputedStyle(pane).transform).e - x : 0;
      const slide = pane.animate([{transform:`translateX(${x + offset}px)`},{transform:`translateX(${offset}px)`}],{duration:reduceMotion.matches ? 1 : 260,easing:glide});
      if (extras.includes(pane)) slide.onfinish = () => pane.remove();
      else pane.style.transform = '';
    }
  }
  const gap = () => { const [a,b] = [...fingers.values()]; return Math.hypot(a.x - b.x,a.y - b.y); };
  surface.addEventListener('pointerdown', event => {
    if (event.target.tagName === 'VIDEO' || closing || event.button > 0) return;
    fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    surface.setPointerCapture(event.pointerId);
    if (fingers.size === 2 && !liveItem.video) {
      if (gesture?.mode === 'slide') settleDrag(gesture.x || 0);
      const [a,b] = [...fingers.values()];
      gesture = {mode:'pinch',spread:gap(),scale:zoom.scale,x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    } else if (fingers.size === 1) {
      gesture = {mode:'',startX:event.clientX,startY:event.clientY,originX:zoom.x,originY:zoom.y,
        lastX:event.clientX,lastY:event.clientY,time:event.timeStamp,vx:0,vy:0,x:0,y:0};
    }
  });
  surface.addEventListener('pointermove', event => {
    const finger = fingers.get(event.pointerId);
    if (!finger || !gesture) return;
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (gesture.mode === 'pinch') {
      if (fingers.size < 2) return;
      const [a,b] = [...fingers.values()], x = (a.x+b.x)/2, y = (a.y+b.y)/2;
      zoom.x += x - gesture.x;
      zoom.y += y - gesture.y;
      gesture.x = x;
      gesture.y = y;
      zoomTo(gesture.scale * gap() / gesture.spread,x,y);
      return;
    }
    const x = event.clientX - gesture.startX, y = event.clientY - gesture.startY;
    const passed = Math.max(1,event.timeStamp - gesture.time);
    gesture.vx = gesture.vx * .6 + (event.clientX - gesture.lastX) / passed * .4;
    gesture.vy = gesture.vy * .6 + (event.clientY - gesture.lastY) / passed * .4;
    Object.assign(gesture,{lastX:event.clientX,lastY:event.clientY,time:event.timeStamp});
    if (!gesture.mode) {
      if (Math.hypot(x,y) < 8) return;
      if (zoom.scale > 1) gesture.mode = 'pan';
      else if (Math.abs(x) > Math.abs(y)) gesture.mode = 'slide';
      else gesture.mode = y > 0 && !slideshow ? 'dismiss' : 'none';
    }
    if (gesture.mode === 'pan') {
      zoom.x = gesture.originX + x;
      zoom.y = gesture.originY + y;
      placeZoom();
    } else if (gesture.mode === 'slide') {
      peek(Math.sign(-x) || 1);
      gesture.x = neighbour(Math.sign(-x)) ? x : x * .28;
      placeDrag(gesture.x);
    } else if (gesture.mode === 'dismiss') {
      gesture.y = Math.max(0,y);
      livePane.style.transform = `translate(${x * .7}px,${gesture.y}px) scale(${Math.max(.7,1 - gesture.y / 1100)})`;
      viewer.style.setProperty('--dim',String(Math.max(.25,1 - gesture.y / 420)));
    }
  });
  function endGesture(event, cancelled = false) {
    if (!fingers.delete(event.pointerId) || !gesture) return;
    const done = gesture;
    if (done.mode === 'pinch') {
      if (fingers.size) return;
      gesture = undefined;
      if (zoom.scale < 1.08) { zoom.scale = 1; placeZoom(true); }
      return;
    }
    gesture = undefined;
    const x = event.clientX, y = event.clientY;
    if (done.mode === 'slide') {
      const side = Math.sign(-done.x), flung = Math.abs(done.vx) > .42 && Math.sign(-done.vx) === side;
      if (!cancelled && neighbour(side) && (flung || Math.abs(done.x) > surface.clientWidth * .24)) step(side,done.x);
      else settleDrag(done.x);
    } else if (done.mode === 'dismiss') {
      if (!cancelled && (done.y > 110 || done.vy > .55)) { closeViewer(); return; }
      const back = livePane.style.transform;
      livePane.style.transform = '';
      livePane.animate([{transform:back},{transform:'none'}],{duration:reduceMotion.matches ? 1 : 260,easing:glide});
      viewer.style.removeProperty('--dim');
    } else if (!done.mode && !cancelled) {
      const photo = fitted(liveItem);
      const inside = x >= photo.left && x <= photo.left + photo.width && y >= photo.top && y <= photo.top + photo.height;
      if (event.pointerType === 'mouse') {
        if (!inside && zoom.scale === 1) closeViewer();
        else if (!liveItem.video) zoomTo(zoom.scale > 1 ? 1 : 2.4,x,y,true);
      } else if (event.timeStamp - lastTap.time < 320 && Math.hypot(x - lastTap.x,y - lastTap.y) < 36) {
        lastTap.time = 0;
        if (!liveItem.video) zoomTo(zoom.scale > 1 ? 1 : 2.6,x,y,true);
      } else {
        lastTap = {time:event.timeStamp,x,y};
      }
    }
  }
  surface.addEventListener('pointerup', event => endGesture(event));
  surface.addEventListener('pointercancel', event => endGesture(event,true));
  surface.addEventListener('wheel', event => {
    if (!liveItem || liveItem.video) return;
    event.preventDefault();
    zoomTo(zoom.scale * Math.exp(-event.deltaY * (event.ctrlKey ? .012 : .0022)),event.clientX,event.clientY);
  },{passive:false});

  viewer.addEventListener('cancel', event => { event.preventDefault(); closeViewer(); });
  viewer.addEventListener('keydown', event => {
    if (event.target.tagName === 'VIDEO') return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  viewer.addEventListener('close', () => {
    clearTimeout(slideTimer);
    clearTimeout(detailTimer);
    slideshow = playing = closing = false;
    document.body.style.overflow = '';
    viewer.classList.remove('closing');
    viewer.style.removeProperty('--dim');
    releasePane(livePane);
    surface.replaceChildren();
    peeks.clear();
    fingers.clear();
    gesture = undefined;
    abandon(liveItem);
    const item = liveItem;
    livePane = liveItem = undefined;
    byId('filmstrip').replaceChildren();
    if (state.view === 'favorites') {
      const id = previousFocus?.dataset?.id;
      render();
      const replacement = id && content.querySelector(`[data-id="${id}"]`);
      (replacement || tabs.querySelector('[aria-current]'))?.focus({preventScroll:true});
      return;
    }
    const target = item && launch?.querySelector(`[data-id="${item.id}"]`) || previousFocus;
    target?.focus({preventScroll:true});
  });

  /* The time of day follows along while a guest scrolls through the photos. */
  function addTimePill() {
    const pill = byId('time-pill');
    let waiting = false, hide;
    addEventListener('scroll', () => {
      if (waiting || viewer.open) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        // Two points, because the first can land in the gap between photos.
        const card = [.5,.44].map(part => document.elementFromPoint(innerWidth * part,innerHeight * .38)?.closest('.media-card')).find(Boolean);
        const item = card && itemById.get(card.dataset.id);
        const label = item && [timeOf(item),state.view !== 'event' && events.get(item.event)?.title].filter(Boolean).join(' · ');
        clearTimeout(hide);
        if (!label) { pill.classList.remove('shown'); return; }
        if (pill.textContent !== label) pill.textContent = label;
        pill.classList.add('shown');
        hide = setTimeout(() => pill.classList.remove('shown'),1100);
      });
    },{passive:true});
  }

  function buildPhotoWall() {
    const wall = byId('print-wall');
    const sequence = (data.collage || []).map((id,index)=>({
      item: itemById.get(id), caption: data.collageTitles?.[index] || '',
    })).filter(entry=>entry.item);
    if (!sequence.length) return;
    byId('photo-wall').hidden = false;
    const controls = document.querySelectorAll('[data-wall-mode]');
    const dock = byId('wall-dock');
    const hands = byId('wall-clock');
    const caption = byId('wall-time');
    const position = byId('wall-position');
    const previous = byId('wall-prev');
    const next = byId('wall-next');
    const gather = byId('wall-gather');
    const chronological = sequence.slice().sort((a,b)=>a.item.date.localeCompare(b.item.date));
    const minutes = chronological.map(({item}) => { const at = new Date(item.date); return at.getHours() * 60 + at.getMinutes(); });
    const cards = new Map();
    const homes = [];
    let activeIndex = -1;
    let scheduled = false;
    position.max = String(chronological.length);
    function showTimelinePhoto(index) {
      if (activeIndex === index) return;
      if (activeIndex >= 0) cards.get(chronological[activeIndex].item.id).removeAttribute('aria-current');
      activeIndex = index;
      const {item,caption:title} = chronological[index];
      cards.get(item.id).setAttribute('aria-current','true');
      position.value = String(index + 1);
      position.setAttribute('aria-valuetext',[timeOf(item),title].filter(Boolean).join(' · '));
      caption.textContent = title;
      previous.disabled = index === 0;
      next.disabled = index === chronological.length - 1;
    }
    // The clock runs between photos as the strip moves, and the nearest print grows.
    function readTimeline() {
      scheduled = false;
      if (wall.dataset.layout !== 'timeline') return;
      const center = wall.getBoundingClientRect().left + wall.clientWidth / 2;
      const spots = chronological.map(entry => {
        const box = cards.get(entry.item.id).getBoundingClientRect();
        return box.left + box.width / 2 - center;
      });
      const spacing = Math.max(1,spots[1] - spots[0] || 1);
      const along = Math.max(0,Math.min(spots.length - 1,-spots[0] / spacing));
      const from = Math.floor(along), to = Math.min(spots.length - 1,from + 1);
      const now = Math.round(minutes[from] + (minutes[to] - minutes[from]) * (along - from));
      hands.textContent = `${String(Math.floor(now / 60)).padStart(2,'0')}:${String(now % 60).padStart(2,'0')}`;
      for (const [index,entry] of chronological.entries()) {
        const focus = Math.exp(-((index - along) ** 2) / .7);
        cards.get(entry.item.id).style.setProperty('--focus',focus.toFixed(3));
      }
      showTimelinePhoto(Math.round(along));
    }
    function seekTimeline(index, animate = true) {
      index = Math.max(0,Math.min(chronological.length - 1,index));
      const card = cards.get(chronological[index].item.id);
      const frame = wall.getBoundingClientRect();
      const box = card.getBoundingClientRect();
      wall.scrollTo({
        left:wall.scrollLeft + box.left - frame.left + (box.width - wall.clientWidth) / 2,
        behavior:animate && !reduceMotion.matches ? 'smooth' : 'instant',
      });
      if (!animate) readTimeline();
    }
    wall.addEventListener('scroll', () => {
      if (scheduled || wall.dataset.layout !== 'timeline') return;
      scheduled = true;
      requestAnimationFrame(readTimeline);
    }, {passive:true});
    position.addEventListener('input', () => seekTimeline(Number(position.value) - 1));
    previous.addEventListener('click', () => seekTimeline(activeIndex - 1));
    next.addEventListener('click', () => seekTimeline(activeIndex + 1));

    // Prints lie loose on the table: push one, throw one, gather them again.
    let top = 1;
    function loosen(button) {
      const at = {x:0,y:0,vx:0,vy:0};
      let hold, frame, moved = false;
      const place = lean => {
        button.style.setProperty('--dx',at.x.toFixed(1) + 'px');
        button.style.setProperty('--dy',at.y.toFixed(1) + 'px');
        button.style.setProperty('--lean',Math.max(-9,Math.min(9,lean)).toFixed(2) + 'deg');
      };
      const bound = () => {
        const left = -button.offsetLeft, right = wall.clientWidth - button.offsetLeft - button.offsetWidth;
        const up = -button.offsetTop - 10, down = wall.clientHeight - button.offsetTop - button.offsetHeight + 10;
        if (at.x < left || at.x > right) { at.x = Math.max(left,Math.min(right,at.x)); at.vx *= -.35; }
        if (at.y < up || at.y > down) { at.y = Math.max(up,Math.min(down,at.y)); at.vy *= -.35; }
      };
      function glideOn(last = performance.now()) {
        frame = requestAnimationFrame(now => {
          const passed = Math.min(34,Math.max(1,now - last));
          at.x += at.vx * passed;
          at.y += at.vy * passed;
          const drag = Math.exp(-passed / 190);
          at.vx *= drag;
          at.vy *= drag;
          bound();
          place(at.vx * 9);
          if (Math.hypot(at.vx,at.vy) > .02) glideOn(now);
          else { place(0); button.classList.remove('held'); }
        });
      }
      button.addEventListener('pointerdown', event => {
        moved = false;
        if (wall.dataset.layout !== 'collage' || event.button > 0) return;
        cancelAnimationFrame(frame);
        hold = {id:event.pointerId,x:event.clientX - at.x,y:event.clientY - at.y,startX:event.clientX,startY:event.clientY,
          lastX:event.clientX,lastY:event.clientY,time:event.timeStamp};
        at.vx = at.vy = 0;
      });
      button.addEventListener('pointermove', event => {
        if (hold?.id !== event.pointerId) return;
        if (!moved) {
          const x = Math.abs(event.clientX - hold.startX), y = Math.abs(event.clientY - hold.startY);
          if (Math.hypot(x,y) < 7) return;
          if (event.pointerType === 'touch' && y > x) { hold = undefined; return; }
          moved = true;
          button.setPointerCapture(event.pointerId);
          button.classList.add('held');
          button.style.zIndex = String(++top);
          gather.hidden = false;
        }
        const passed = Math.max(1,event.timeStamp - hold.time);
        at.vx = at.vx * .5 + (event.clientX - hold.lastX) / passed * .5;
        at.vy = at.vy * .5 + (event.clientY - hold.lastY) / passed * .5;
        Object.assign(hold,{lastX:event.clientX,lastY:event.clientY,time:event.timeStamp});
        at.x = event.clientX - hold.x;
        at.y = event.clientY - hold.y;
        bound();
        place(at.vx * 9);
      });
      const drop = event => {
        if (hold?.id !== event.pointerId) return;
        const still = event.timeStamp - hold.time > 90;
        hold = undefined;
        if (!moved) return;
        if (still || reduceMotion.matches) at.vx = at.vy = 0;
        glideOn();
      };
      button.addEventListener('pointerup',drop);
      button.addEventListener('pointercancel',drop);
      button.addEventListener('dragstart',event => event.preventDefault());
      homes.push(() => {
        cancelAnimationFrame(frame);
        Object.assign(at,{x:0,y:0,vx:0,vy:0});
        button.classList.remove('held');
        button.style.zIndex = '';
        place(0);
      });
      return () => { const was = moved; moved = false; return was; };
    }
    const tidy = () => { for (const home of homes) home(); gather.hidden = true; top = 1; };
    gather.addEventListener('click', () => { tidy(); document.querySelector('[data-wall-mode="collage"]').focus({preventScroll:true}); });

    let transition;
    function layout(mode) {
      if (mode === wall.dataset.layout) return;
      const arranged = mode === 'timeline' ? chronological : sequence;
      const update = () => {
        tidy();
        wall.dataset.layout = mode;
        for (const button of controls) button.setAttribute('aria-pressed',String(button.dataset.wallMode === mode));
        for (const entry of arranged) {
          const card = cards.get(entry.item.id);
          card.dataset.cursor = mode === 'timeline' ? 'Open' : 'Drag';
          wall.append(card);
        }
        dock.hidden = mode !== 'timeline';
        wall.scrollTo({left:0,behavior:'instant'});
        if (activeIndex >= 0) cards.get(chronological[activeIndex].item.id).removeAttribute('aria-current');
        activeIndex = -1;
        if (!dock.hidden) seekTimeline(0,false);
      };
      transition?.skipTransition();
      if (!reduceMotion.matches && typeof document.startViewTransition === 'function') {
        for (const [slot,entry] of sequence.entries()) cards.get(entry.item.id).style.viewTransitionName = 'print-' + slot;
        const running = document.startViewTransition(update);
        transition = running;
        running.finished.catch(()=>{}).then(() => {
          if (transition === running) for (const card of cards.values()) card.style.viewTransitionName = '';
        });
      } else {
        update();
        animateCards(arranged.map(entry=>cards.get(entry.item.id)));
      }
    }
    for (const [slot, entry] of sequence.entries()) {
      const {item,caption} = entry;
      const button = make('button','wedding-print');
      button.type = 'button';
      button.dataset.slot = String(slot);
      button.dataset.id = item.id;
      button.dataset.cursor = 'Drag';
      button.setAttribute('aria-label','Open ' + (caption || item.name));
      button.append(thumbnail(item.thumb,{large:true}),make('span','print-caption',caption));
      const wasThrown = loosen(button);
      button.addEventListener('click', () => {
        if (wasThrown()) return;
        const shown = Array.from(wall.children).map(card=>sequence[Number(card.dataset.slot)].item);
        openViewer(shown.findIndex(photo=>photo.id===item.id),shown,{source:button});
      });
      cards.set(item.id,button);
      wall.append(button);
    }
    // The prints are dealt onto the table the first time they come into view.
    if (!reduceMotion.matches && 'IntersectionObserver' in window && wall.getBoundingClientRect().top > innerHeight) {
      const deal = [...cards.values()].map((card,index) => {
        const side = [0,-1,1,-1,1,-1,1][index] || 0;
        const drop = card.animate([
          {opacity:0,transform:`translate(${side * 90}px,-120px) rotate(${side * 16 || 7}deg) scale(1.16)`},
          {opacity:1,offset:.45},
          {opacity:1},
        ],{duration:760,delay:index * 85,easing:'cubic-bezier(.2,.75,.2,1)',fill:'backwards'});
        drop.pause();
        return drop;
      });
      const watch = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        for (const drop of deal) drop.play();
      },{threshold:.12});
      watch.observe(wall);
    }
    for (const button of controls) button.addEventListener('click',()=>layout(button.dataset.wallMode));
    addEventListener('resize',() => { if (!gather.hidden) tidy(); if (!dock.hidden) readTimeline(); },{passive:true});
    const highlights = (data.slideshow || []).map(id=>itemById.get(id)).filter(Boolean);
    for (const button of document.querySelectorAll('[data-slideshow]')) {
      button.hidden = !highlights.length;
      button.addEventListener('click',()=>openViewer(0,highlights,{play:true}));
    }
  }
  buildPhotoWall();
  addTimePill();
  showFilms();
  render();
}
