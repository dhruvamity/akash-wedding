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
};
byId('open-search').innerHTML = icons.search;
byId('search-symbol').innerHTML = icons.search;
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
  const phoneQuery = '(max-width: 650px), (max-width: 900px) and (max-height: 500px) and (pointer: coarse)';
  const phone = matchMedia(phoneQuery);
  const batch = () => phone.matches ? 28 : 72;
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
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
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
  let detailTimer, detailImage;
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
  const shortDateFormat = new Intl.DateTimeFormat('en-GB',{month:'short',day:'numeric'});
  const longDateFormat = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'});
  const shortDate = value => value ? shortDateFormat.format(new Date(value)) : '';
  const longDate = value => value ? longDateFormat.format(new Date(value)) : '';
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

  const mobileLabels = {all:'Gallery',videos:'Films',favorites:'Saved'};
  const warmCatalog = () => { if (!ready) loadCatalog().catch(()=>{}); };
  const connection = navigator.connection;
  if (!connection?.saveData && !/2g/.test(connection?.effectiveType || '')) {
    byId('hero-image').decode().then(() => {
      if (!document.hidden) {
        if ('requestIdleCallback' in window) requestIdleCallback(warmCatalog);
        else setTimeout(warmCatalog,250);
      }
    }).catch(()=>{});
  }
  for (const [id, label] of nav) {
    for (const container of ['top-nav','view-tabs','mobile-nav']) {
      const button = make('button','',label);
      button.type = 'button';
      button.dataset.view = id;
      if (container === 'mobile-nav') {
        button.innerHTML = icons[id];
        button.append(make('span','',mobileLabels[id] || label));
      }
      if (id !== 'events') {
        button.addEventListener('pointerdown',warmCatalog,{once:true,passive:true});
        button.addEventListener('focus',warmCatalog,{once:true});
      }
      button.addEventListener('click', () => go(id, '', container !== 'view-tabs'));
      byId(container).appendChild(button);
    }
  }
  byId('open-search').addEventListener('click', () => {
    section.scrollIntoView({block:'start',behavior:'instant'});
    search.focus({preventScroll:true});
  });
  byId('back').addEventListener('click', () => go(state.view === 'person' ? 'people' : 'events', '', true));
  search.addEventListener('input', () => { state.limit = batch(); render(); });
  byId('sort').addEventListener('change', () => { state.limit = batch(); render(); });
  byId('more').addEventListener('click', () => {
    if (state.view === 'people' && !search.value.trim()) {
      appendPeople();
    } else {
      state.limit += batch();
      renderMedia(true);
    }
  });

  const tabs = byId('view-tabs');
  const indicator = tabs.querySelector('.tab-indicator');
  function placeIndicator() {
    const selected = tabs.querySelector('[aria-pressed="true"]');
    if (!selected) return;
    indicator.style.setProperty('--tab-width', selected.offsetWidth + 'px');
    indicator.style.setProperty('--tab-left', selected.offsetLeft + 'px');
    indicator.style.setProperty('--tab-top', selected.offsetTop + 'px');
    indicator.style.setProperty('--tab-height', selected.offsetHeight + 'px');
    indicator.classList.add('ready');
  }
  new ResizeObserver(placeIndicator).observe(tabs);
  document.fonts?.ready.then(placeIndicator);

  function animateCards(cards) {
    if (reduceMotion.matches) return;
    cards.slice(0, phone.matches ? 4 : 8).forEach((card, index) => card.animate(
      [{opacity:.75, transform:'translateY(5px)'},{opacity:1, transform:'translateY(0)'}],
      {duration:210, delay:index*12, easing:'cubic-bezier(.22,.8,.2,1)', fill:'backwards'},
    ));
  }
  function header(title, note, marathi = '') {
    const nativeTitle = byId('section-marathi');
    nativeTitle.textContent = marathi;
    nativeTitle.hidden = !marathi;
    byId('section-title').textContent = title;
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
  const pictureObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting) continue;
      pictureObserver.unobserve(target);
      pendingPictures.get(target)?.();
      pendingPictures.delete(target);
    }
  }, {rootMargin:phone.matches ? '64px' : '240px'}) : null;

  function thumbnail(src, lazy = true, media = phoneQuery) {
    const picture = make('picture');
    const compact = make('source');
    const img = make('img');
    img.alt = '';
    img.decoding = 'async';
    img.fetchPriority = 'low';
    compact.media = media;
    picture.append(compact,img);
    const load = () => {
      compact.srcset = url(src.replace(/^thumbs\//,'grid/'));
      img.src = url(src);
    };
    if (lazy && pictureObserver) {
      pendingPictures.set(picture,load);
      pictureObserver.observe(picture);
    } else {
      load();
    }
    return picture;
  }

  function eventCard(event) {
    const card = make('button','event-card');
    card.type = 'button';
    const photo = make('span','event-image');
    photo.append(thumbnail(event.cover));
    if (event.position) photo.style.setProperty('--position',event.position);
    const info = make('span','event-info');
    const arrow = make('span','arrow','↗');
    arrow.setAttribute('aria-hidden','true');
    info.append(make('strong','',event.title), make('small','',mediaCount(event.photos,event.videos)), arrow);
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
    const photo = person.portrait ? image(person.portrait,'') : thumbnail(person.feature);
    const panel = make('span','featured-caption');
    const name = make('strong','',personName(person));
    const meta = make('small','',mediaCount(person.photos,person.videos));
    const arrow = make('span','featured-arrow','↗');
    arrow.setAttribute('aria-hidden','true');
    const label = make('span','featured-marathi marathi',marathiRole(person));
    label.lang = 'mr';
    panel.append(label,name,meta,arrow);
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
  function mediaCard(item, index) {
    const card = make('button','media-card');
    card.type = 'button';
    card.setAttribute('aria-label',`Open ${item.video ? 'video' : 'photo'} ${item.name}`);
    const tile = make('span','media-tile');
    tile.append(thumbnail(item.thumb));
    if (item.video) {
      const badge = make('span','video-badge');
      badge.innerHTML = icons.play;
      badge.append(document.createTextNode(clipTime(item.duration)));
      tile.append(badge);
    }
    const note = make('span','card-note');
    note.append(make('span','',item.name),make('span','',favorite.has(item.id) ? '♥' : shortDate(item.date)));
    card.append(tile,note);
    card.addEventListener('click', () => openViewer(index));
    return card;
  }
  function empty(text) { content.append(make('p','empty',text)); }

  function render() {
    const term = search.value.trim().toLowerCase();
    const titleView = state.view === 'event' ? 'events' : state.view === 'person' ? 'people' : state.view;
    for (const button of byId('view-tabs').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.view === titleView));
    placeIndicator();
    for (const button of document.querySelectorAll('#top-nav button, #mobile-nav button')) {
      if (button.dataset.view === titleView) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    byId('back').hidden = !state.key || Boolean(term);
    byId('more-panel').hidden = true;
    byId('sort-wrap').hidden = true;
    for (const picture of content.querySelectorAll('picture')) pictureObserver?.unobserve(picture);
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
      header(event.title,[event.when,mediaCount(event.photos,event.videos)].filter(Boolean).join(' · '));
    } else if (state.view === 'person') {
      const person = people.get(state.key);
      const matches = new Set(person.items);
      filtered = items.filter(item=>matches.has(item.id) && (!state.together ||
        couple().every(album=>item.people.includes(album.id))));
      const videoCount = filtered.filter(item=>item.video).length;
      header(personName(person), mediaCount(filtered.length-videoCount,videoCount) + (person.role ? '' : ' · Suggested matches'), marathiRole(person));
    } else if (state.view === 'videos') {
      filtered = items.filter(item=>item.video);
      header('Wedding films',count(filtered.length,'video'));
    } else if (state.view === 'favorites') {
      filtered = items.filter(item=>favorite.has(item.id));
      header('Favorites',count(filtered.length,'saved item'));
    } else {
      filtered = items;
      header('All media',mediaCount(data.photos,data.videos));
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
    button.append(image(person.cover,''),make('span','','View cover photo'),make('span','cover-link-arrow','↗'));
    button.lastElementChild.setAttribute('aria-hidden','true');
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

  function openViewer(index, sequence = filtered, play = false) {
    if (!sequence.length) return;
    stack = sequence === filtered && byId('sort').value === 'newest' ?
      sequence.slice().reverse() : sequence.slice();
    current = index;
    slideshow = play;
    playing = play;
    byId('slideshow-toggle').hidden = !slideshow;
    byId('slide-track').hidden = !slideshow;
    previousFocus = document.activeElement;
    paintViewer();
    if (!viewer.open) viewer.showModal();
    document.body.style.overflow = 'hidden';
    byId(slideshow ? 'slideshow-toggle' : 'viewer-close').focus();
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
      paintViewer();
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
    strip.replaceChildren();
    const start = Math.max(0, Math.min(current - 3, stack.length - 7));
    const stop = Math.min(start + 7, stack.length);
    for (let index=start; index<stop; index++) {
      const item = stack[index];
      const button = make('button','filmthumb');
      button.type = 'button';
      button.setAttribute('aria-label', 'Go to ' + item.name);
      button.setAttribute('aria-current', index === current ? 'true' : 'false');
      if (video) {
        button.append(make('span','film-index',fmt.format(index + 1)));
      } else {
        button.append(thumbnail(item.thumb,false,'all'));
      }
      if (item.video) button.append(make('span','filmplay','▶'));
      button.addEventListener('click', () => step(index-current));
      strip.append(button);
    }
    strip.hidden = stack.length < 2;
    if (focused) strip.querySelector('[aria-current="true"]')?.focus({preventScroll:true});
  }
  function clearViewerMedia() {
    clearTimeout(detailTimer);
    detailImage?.removeAttribute('src');
    detailImage = undefined;
    const surface = byId('viewer-media');
    const video = surface.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    surface.replaceChildren();
  }
  function paintViewer() {
    const item = stack[current];
    if (!item) return;
    clearViewerMedia();
    const surface = byId('viewer-media');
    if (item.video) {
      const player = make('video');
      player.controls = true;
      player.playsInline = true;
      player.preload = phone.matches ? 'auto' : 'metadata';
      player.poster = url(phone.matches ? item.thumb.replace(/^thumbs\//,'grid/') : item.thumb);
      player.src = url(phone.matches ? item.play.replace(/^clips\//,'phones/') : item.play);
      surface.append(player);
    } else {
      const start = phone.matches ? item.thumb.replace(/^thumbs\//,'grid/') : item.thumb;
      const picture = image(start,item.name,false,'high');
      surface.append(picture);
      // Keep the first paint fast and skip the detail request when guests swipe past.
      picture.decode().catch(()=>{}).then(() => {
        if (!picture.isConnected) return;
        detailTimer = setTimeout(() => {
          const full = new Image();
          detailImage = full;
          full.fetchPriority = 'low';
          full.src = url(item.thumb.replace(/^thumbs\//,'view/'));
          full.decode().then(() => {
            if (picture.isConnected && detailImage === full) picture.src = full.src;
          }).catch(()=>{});
        },phone.matches ? 100 : 0);
      });
    }
    if (!item.video && !reduceMotion.matches) {
      const picture = surface.firstElementChild;
      picture.decode().then(() => {
        if (!picture.isConnected) return;
        picture.animate(
          [{opacity:.65,transform:'scale(.985)'},{opacity:1,transform:'scale(1)'}],
          {duration:240,easing:'cubic-bezier(.22,.8,.2,1)'},
        );
      }).catch(()=>{});
    }
    drawFilmstrip(item.video && phone.matches);
    byId('viewer-position').textContent = `${fmt.format(current+1)} / ${fmt.format(stack.length)}`;
    byId('viewer-name').textContent = item.name;
    byId('viewer-event').textContent = events.get(item.event)?.title || '';
    byId('viewer-meta').textContent = [longDate(item.date),item.model,item.video && clipTime(item.duration)].filter(Boolean).join(' · ');
    setDownload(byId('viewer-original'),item.original,
      item.name,item.video ? 'Get original video' : 'Get full-size JPG');
    setDownload(byId('viewer-raw'),item.raw,'','Get camera RAW');
    byId('viewer-prev').disabled = !slideshow && current === 0;
    byId('viewer-next').disabled = !slideshow && current === stack.length - 1;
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
  function paintFavorite(item) {
    const selected = favorite.has(item.id);
    byId('viewer-favorite').textContent = selected ? '♥ Saved' : '♡ Save';
    byId('viewer-favorite').setAttribute('aria-pressed',String(selected));
  }
  function step(delta) {
    const next = slideshow ? (current + delta + stack.length) % stack.length : current + delta;
    if (delta && next >= 0 && next < stack.length) { current = next; paintViewer(); }
  }
  byId('viewer-close').addEventListener('click', () => viewer.close());
  byId('viewer-prev').addEventListener('click', () => step(-1));
  byId('viewer-next').addEventListener('click', () => step(1));
  byId('viewer-favorite').addEventListener('click', () => {
    const item = stack[current];
    if (favorite.has(item.id)) favorite.delete(item.id); else favorite.add(item.id);
    persist();
    paintFavorite(item);
  });
  const swipeSurface = byId('viewer-media');
  let swipe;
  swipeSurface.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || event.target.tagName === 'VIDEO') return;
    swipe = {id:event.pointerId, x:event.clientX, y:event.clientY};
  });
  swipeSurface.addEventListener('pointerup', event => {
    if (swipe?.id !== event.pointerId) return;
    const horizontal = swipe.x - event.clientX;
    const vertical = swipe.y - event.clientY;
    if (Math.abs(horizontal) > 42 && Math.abs(horizontal) > Math.abs(vertical) * 1.3) step(Math.sign(horizontal));
    swipe = null;
  });
  swipeSurface.addEventListener('pointercancel', () => { swipe = null; });
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('keydown', event => {
    if (event.target.tagName === 'VIDEO') return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  viewer.addEventListener('close', () => {
    clearTimeout(slideTimer);
    slideshow = playing = false;
    document.body.style.overflow = '';
    clearViewerMedia();
    if (state.view === 'favorites') {
      const focusName = previousFocus?.getAttribute('aria-label');
      render();
      const replacement = [...content.querySelectorAll('button')].find(x=>x.getAttribute('aria-label') === focusName);
      (replacement || byId('view-tabs').querySelector('[aria-pressed="true"]'))?.focus();
    } else {
      const item = itemById.get(stack[current]?.id);
      if (item) for (const card of content.querySelectorAll('.media-card')) {
        if (card.getAttribute('aria-label') === `Open ${item.video ? 'video' : 'photo'} ${item.name}`) {
          const label = card.querySelector('.card-note span:last-child');
          label.textContent = favorite.has(item.id) ? '♥' : shortDate(item.date);
        }
      }
      previousFocus?.focus();
    }
  });
  function buildPhotoWall() {
    const wall = byId('print-wall');
    const sequence = (data.collage || []).map((id,index)=>({
      item: itemById.get(id), caption: data.collageTitles?.[index] || '',
    })).filter(entry=>entry.item);
    if (!sequence.length) return;
    byId('photo-wall').hidden = false;
    const controls = document.querySelectorAll('[data-wall-mode]');
    const dock = byId('wall-dock');
    const caption = byId('wall-time');
    const position = byId('wall-position');
    const previous = byId('wall-prev');
    const next = byId('wall-next');
    const sceneTime = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
    const chronological = sequence.slice().sort((a,b)=>a.item.date.localeCompare(b.item.date));
    const cards = new Map();
    let activeIndex = -1;
    let scheduled = false;
    position.max = String(chronological.length);
    function showTimelinePhoto(index) {
      if (activeIndex === index) return;
      if (activeIndex >= 0) cards.get(chronological[activeIndex].item.id).removeAttribute('aria-current');
      activeIndex = index;
      const {item,caption:title} = chronological[index];
      const label = [item.date && sceneTime.format(new Date(item.date)), title].filter(Boolean).join(' · ');
      cards.get(item.id).setAttribute('aria-current','true');
      position.value = String(index + 1);
      position.setAttribute('aria-valuetext',label);
      caption.textContent = label;
      previous.disabled = index === 0;
      next.disabled = index === chronological.length - 1;
    }
    function readTimeline() {
      scheduled = false;
      if (wall.dataset.layout !== 'timeline') return;
      const center = wall.getBoundingClientRect().left + wall.clientWidth / 2;
      let nearest = 0, distance = Infinity;
      for (const [index,entry] of chronological.entries()) {
        const card = cards.get(entry.item.id);
        const box = card.getBoundingClientRect();
        const gap = Math.abs(box.left + box.width / 2 - center);
        if (gap < distance) { nearest = index; distance = gap; }
      }
      showTimelinePhoto(nearest);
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
      showTimelinePhoto(index);
    }
    wall.addEventListener('scroll', () => {
      if (scheduled || wall.dataset.layout !== 'timeline') return;
      scheduled = true;
      requestAnimationFrame(readTimeline);
    }, {passive:true});
    position.addEventListener('input', () => seekTimeline(Number(position.value) - 1,false));
    previous.addEventListener('click', () => seekTimeline(activeIndex - 1));
    next.addEventListener('click', () => seekTimeline(activeIndex + 1));
    let transition;
    function layout(mode) {
      if (mode === wall.dataset.layout) return;
      const arranged = mode === 'timeline' ? chronological : sequence;
      const update = () => {
        wall.dataset.layout = mode;
        for (const button of controls) button.setAttribute('aria-pressed',String(button.dataset.wallMode === mode));
        for (const entry of arranged) wall.append(cards.get(entry.item.id));
        dock.hidden = mode !== 'timeline';
        wall.scrollTo({left:0,behavior:'instant'});
        if (activeIndex >= 0) cards.get(chronological[activeIndex].item.id).removeAttribute('aria-current');
        activeIndex = -1;
        if (!dock.hidden) seekTimeline(0,false);
      };
      transition?.skipTransition();
      if (!reduceMotion.matches && typeof document.startViewTransition === 'function') {
        transition = document.startViewTransition(update);
        transition.finished.catch(()=>{});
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
      button.style.viewTransitionName = 'print-' + slot;
      button.setAttribute('aria-label','Open ' + (caption || item.name));
      button.append(thumbnail(item.thumb),make('span','print-caption',caption));
      button.addEventListener('click', () => {
        const shown = Array.from(wall.children).map(card=>sequence[Number(card.dataset.slot)].item);
        openViewer(shown.findIndex(photo=>photo.id===item.id),shown);
      });
      cards.set(item.id,button);
      wall.append(button);
    }
    for (const button of controls) button.addEventListener('click',()=>layout(button.dataset.wallMode));
    const highlights = (data.slideshow || []).map(id=>itemById.get(id)).filter(Boolean);
    for (const button of document.querySelectorAll('[data-slideshow]')) {
      button.hidden = !highlights.length;
      button.addEventListener('click',()=>openViewer(0,highlights,true));
    }
  }
  function addPortraitPointer() {
    const portrait = document.querySelector('.hero-media');
    const light = portrait.querySelector('.portrait-light');
    const precise = matchMedia('(hover:hover) and (pointer:fine)');
    let frame = 0, x, y;
    portrait.addEventListener('pointermove', event => {
      if (!precise.matches || reduceMotion.matches || event.pointerType !== 'mouse') return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const box = portrait.getBoundingClientRect();
        light.style.translate = `${x - box.left}px ${y - box.top}px`;
        portrait.style.setProperty('--portrait-x', `${(box.width / 2 - x + box.left) * .028}px`);
        portrait.style.setProperty('--portrait-y', `${(box.height / 2 - y + box.top) * .028}px`);
        portrait.classList.add('portrait-tracking');
      });
    }, {passive:true});
    portrait.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      frame = 0;
      portrait.classList.remove('portrait-tracking');
    });
  }
  buildPhotoWall();
  addPortraitPointer();
  render();
}
