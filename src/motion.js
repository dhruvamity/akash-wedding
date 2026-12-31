'use strict';
/* Decorative motion only. The gallery works without this file, and it stays still for reduced motion. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = matchMedia('(hover:hover) and (pointer:fine)');
  const hero = document.querySelector('.hero');
  const portrait = hero.querySelector('.hero-media');
  const dots = () => Math.min(devicePixelRatio || 1,mouse.matches ? 2 : 1.75);
  const clamp = (value,low,high) => Math.max(low,Math.min(high,value));

  function layer(host, className) {
    const canvas = document.createElement('canvas');
    canvas.className = className;
    canvas.setAttribute('aria-hidden','true');
    host.append(canvas);
    const pen = canvas.getContext('2d');
    const size = {width:0,height:0};
    const fit = () => {
      const scale = dots();
      size.width = canvas.clientWidth;
      size.height = canvas.clientHeight;
      canvas.width = Math.round(size.width * scale);
      canvas.height = Math.round(size.height * scale);
      pen.setTransform(scale,0,0,scale,0,0);
    };
    return {canvas,pen,size,fit};
  }

  /* Antarpat: the cloth held between the couple falls once their picture is ready. */
  function dropCloth() {
    const cloth = portrait.querySelector('.antarpat'), cover = document.getElementById('hero-image');
    if (calm.matches) return cloth.remove();
    if (!cover.complete) {
      for (const drop of cloth.getAnimations()) {
        drop.pause();
        Promise.race([cover.decode().catch(()=>{}),new Promise(done => setTimeout(done,2500))]).then(() => drop.play());
      }
    }
    cloth.addEventListener('animationend',() => cloth.remove(),{once:true});
  }

  /* Akshata: guests shower the couple with coloured rice. */
  function addAkshata() {
    if (calm.matches) return;
    const button = document.getElementById('akshata');
    const {pen,size,fit} = layer(portrait,'akshata-layer');
    const colours = ['#fffaf0','#fff3d8','#fbe3a6','#f3bf4a','#e39b22','#d4423d'];
    const gravity = 1150;
    let grains = [], frame = 0, last = 0;
    new ResizeObserver(fit).observe(portrait);
    function draw(now) {
      const passed = Math.min(.034,(now - last) / 1000);
      last = now;
      pen.clearRect(0,0,size.width,size.height);
      grains = grains.filter(grain => grain.y < size.height + 14);
      for (const grain of grains) {
        if ((grain.wait -= passed) > 0) continue;
        grain.vy += gravity * passed;
        grain.x += grain.vx * passed;
        grain.y += grain.vy * passed;
        grain.turn += grain.spin * passed;
        pen.save();
        pen.translate(grain.x,grain.y);
        pen.rotate(grain.turn);
        pen.fillStyle = grain.colour;
        pen.beginPath();
        // The grain narrows as it tumbles.
        pen.ellipse(0,0,grain.size,grain.size * (.2 + .2 * Math.abs(Math.cos(grain.turn * 1.7))),0,0,Math.PI * 2);
        pen.fill();
        pen.restore();
      }
      frame = grains.length ? requestAnimationFrame(draw) : 0;
    }
    function wake() {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
    const grain = values => ({
      turn:Math.random() * 6,spin:(Math.random() - .5) * 16,size:3.4 + Math.random() * 2.6,
      colour:colours[Math.floor(Math.random() ** 1.3 * colours.length)],wait:0,...values,
    });
    function shower(x, y, count) {
      if (grains.length > 420) return;
      for (let index = 0; index < count; index++) {
        const side = index % 2, fromX = side ? size.width + 8 : -8, fromY = size.height * (.5 + Math.random() * .45);
        const flight = .5 + Math.random() * .42;
        const toX = x + (Math.random() + Math.random() - 1) * size.width * .2;
        const toY = y + (Math.random() + Math.random() - 1) * size.height * .16;
        grains.push(grain({x:fromX,y:fromY,vx:(toX - fromX) / flight,
          vy:(toY - fromY) / flight - gravity * flight / 2,wait:Math.random() * .22}));
      }
      wake();
    }
    button.hidden = false;
    button.addEventListener('click', event => { event.stopPropagation(); shower(size.width * .5,size.height * .3,150); });
    portrait.addEventListener('click', event => {
      const box = portrait.getBoundingClientRect();
      shower(event.clientX - box.left,event.clientY - box.top,90);
    });
    let travelled = 0, before;
    portrait.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const box = portrait.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
      if (before) travelled += Math.hypot(x - before.x,y - before.y);
      before = {x,y};
      if (travelled < 46) return;
      travelled = 0;
      grains.push(grain({x,y,vx:(Math.random() - .5) * 90,vy:-60 - Math.random() * 90}));
      wake();
    },{passive:true});
    portrait.addEventListener('pointerleave',() => { before = undefined; });
  }

  /* The cover shifts a little with the cursor. */
  function addParallax() {
    let frame = 0, x = 0, y = 0;
    portrait.addEventListener('pointermove', event => {
      if (!mouse.matches || calm.matches || event.pointerType !== 'mouse') return;
      x = event.clientX;
      y = event.clientY;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const box = portrait.getBoundingClientRect();
        portrait.style.setProperty('--portrait-x',`${(box.width / 2 - x + box.left) * .028}px`);
        portrait.style.setProperty('--portrait-y',`${(box.height / 2 - y + box.top) * .028}px`);
        portrait.classList.add('portrait-tracking');
      });
    },{passive:true});
    portrait.addEventListener('pointerleave',() => portrait.classList.remove('portrait-tracking'));
  }

  /* The title's letters lean toward the cursor, each from its own baseline. */
  async function addLeaningTitle() {
    if (!mouse.matches || calm.matches) return;
    await document.fonts?.ready;
    const title = document.getElementById('page-title');
    const size = parseFloat(getComputedStyle(title).fontSize);
    const walker = document.createTreeWalker(title,NodeFilter.SHOW_TEXT), texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    title.setAttribute('aria-label',title.textContent);
    const letters = [];
    for (const text of texts) {
      // Remember the typeset positions so splitting the word keeps its kerning.
      const spots = [...text.data].map((_,index) => {
        const range = document.createRange();
        range.setStart(text,index);
        range.setEnd(text,index + 1);
        return range.getBoundingClientRect().left;
      });
      const group = document.createElement('span');
      group.setAttribute('aria-hidden','true');
      const spans = [...text.data].map(character => {
        if (character === ' ') { group.append(' '); return null; }
        const letter = document.createElement('span');
        letter.className = 'letter';
        letter.textContent = character;
        group.append(letter);
        return letter;
      });
      text.replaceWith(group);
      let correction = 0;
      const now = spans.map(letter => letter?.getBoundingClientRect().left);
      const origin = now[0] - spots[0];
      spans.forEach((letter,index) => {
        if (!letter) return;
        const shift = spots[index] - (now[index] - origin) - correction;
        if (Math.abs(shift) > .05) letter.style.marginLeft = (shift / size).toFixed(4) + 'em';
        correction += shift;
        letters.push({letter,angle:0,lift:0});
      });
    }
    let frame = 0, pointer = null;
    function lean() {
      let moving = false;
      const spots = letters.map(({letter}) => [letter.offsetLeft + letter.offsetWidth / 2,letter.offsetTop + letter.offsetHeight / 2]);
      const box = title.offsetParent.getBoundingClientRect();
      letters.forEach((entry,index) => {
        let angle = 0, lift = 0;
        if (pointer) {
          const x = pointer.x - box.left - spots[index][0], y = pointer.y - box.top - spots[index][1];
          const near = Math.exp(-(x * x + y * y) / 32000);
          angle = clamp(x / 9,-13,13) * near;
          lift = -size * .07 * near;
        }
        entry.angle += (angle - entry.angle) * .14;
        entry.lift += (lift - entry.lift) * .14;
        if (Math.abs(angle - entry.angle) > .02 || Math.abs(lift - entry.lift) > .02) moving = true;
        entry.letter.style.transform = `translateY(${entry.lift.toFixed(2)}px) rotate(${entry.angle.toFixed(2)}deg)`;
      });
      frame = moving ? requestAnimationFrame(lean) : 0;
    }
    const wake = () => { frame ||= requestAnimationFrame(lean); };
    hero.addEventListener('pointermove', event => { pointer = {x:event.clientX,y:event.clientY}; wake(); },{passive:true});
    hero.addEventListener('pointerleave',() => { pointer = null; wake(); });
  }

  /* Toran: a marigold and mango-leaf garland that swings when brushed or when the page moves. */
  function addToran() {
    const wall = document.getElementById('photo-wall');
    if (wall.hidden) return;
    const {canvas,pen,size,fit} = layer(wall,'toran');
    const flower = (light, mid, dark) => {
      const side = 96, image = document.createElement('canvas'), brush = image.getContext('2d');
      image.width = image.height = side;
      brush.translate(side / 2,side / 2);
      for (const [ring,[reach,count]] of [[47,15],[38,13],[29,11],[20,8],[11,5]].entries()) {
        for (let index = 0; index < count; index++) {
          brush.save();
          brush.rotate(index / count * Math.PI * 2 + ring * .37);
          const paint = brush.createLinearGradient(0,-reach * .3,0,-reach);
          paint.addColorStop(0,dark);
          paint.addColorStop(.55,mid);
          paint.addColorStop(1,light);
          brush.fillStyle = paint;
          brush.strokeStyle = dark + '66';
          brush.lineWidth = 1;
          brush.beginPath();
          brush.ellipse(0,-reach * .64,reach * .25 + 2,reach * .35,0,0,Math.PI * 2);
          brush.fill();
          brush.stroke();
          brush.restore();
        }
      }
      return image;
    };
    const orange = flower('#f9a13a','#ee7a16','#b8480c'), yellow = flower('#ffdc62','#f8b921','#c67a0b');
    let strands = [], swags = [], bead = 18, frame = 0, last = 0, seen = false, breeze = 0;
    function arrange() {
      fit();
      const small = size.width < 700;
      bead = small ? 15 : 19;
      const gap = small ? 78 : 132, count = Math.max(2,Math.round(size.width / gap)), step = size.width / count;
      const former = strands;
      strands = Array.from({length:count + 1},(_,index) => ({
        x:index * step,length:index % 2 ? (small ? 2 : 3) : (small ? 3 : 5),angle:former[index]?.angle || 0,speed:0,
      }));
      swags = strands.slice(1).map((strand,index) => ({from:strands[index],to:strand}));
      paint();
    }
    function leaf(x, y, turn, long) {
      pen.save();
      pen.translate(x,y);
      pen.rotate(turn);
      pen.fillStyle = '#4c7a37';
      pen.beginPath();
      pen.moveTo(0,0);
      pen.bezierCurveTo(long * .34,long * .25,long * .24,long * .7,0,long);
      pen.bezierCurveTo(-long * .24,long * .7,-long * .34,long * .25,0,0);
      pen.fill();
      pen.fillStyle = '#3a622b';
      pen.beginPath();
      pen.moveTo(0,0);
      pen.bezierCurveTo(-long * .24,long * .3,-long * .2,long * .7,0,long);
      pen.lineTo(0,0);
      pen.fill();
      pen.restore();
    }
    const bloom = (image, x, y, turn, wide) => {
      pen.save();
      pen.translate(x,y);
      pen.rotate(turn);
      pen.drawImage(image,-wide / 2,-wide / 2,wide,wide);
      pen.restore();
    };
    function paint() {
      pen.clearRect(0,0,size.width,size.height);
      const dip = bead * 1.5;
      for (const {from,to} of swags) {
        const sway = (from.angle + to.angle) * bead * .7, width = to.x - from.x;
        leaf(from.x + width / 2 + sway,dip + bead * .1,-(from.angle + to.angle) / 2,bead * 1.9);
        const beads = Math.round(width / (bead * .78));
        for (let index = 1; index < beads; index++) {
          const part = index / beads, sag = 4 * part * (1 - part);
          bloom(index % 3 ? orange : yellow,from.x + width * part + sway * sag,dip * sag - 1,index * .9,bead * .98);
        }
      }
      for (const strand of strands) {
        let x = strand.x, y = 0;
        for (let index = 0; index < strand.length; index++) {
          // Lower flowers lag, so the strand bends as it swings.
          const bend = strand.angle * (1 + index * .16);
          if (index) { x += Math.sin(bend) * bead * .86; y += Math.cos(bend) * bead * .86; }
          if (index === strand.length - 1) {
            for (const turn of [-.5,.5,0]) leaf(x + Math.sin(bend) * bead * .3,y + bead * .3,turn - bend,bead * 1.7);
          }
          bloom(index % 2 ? yellow : orange,x,y,strand.x + index + strand.angle,bead * 1.12);
        }
      }
    }
    function swing(now) {
      const passed = Math.min(.034,(now - last) / 1000);
      last = now;
      let energy = 0;
      for (const strand of strands) {
        strand.speed += (-46 / Math.sqrt(strand.length / 3) * Math.sin(strand.angle) - strand.speed * 1.35 + breeze) * passed;
        strand.angle = clamp(strand.angle + strand.speed * passed,-.95,.95);
        energy = Math.max(energy,Math.abs(strand.speed) + Math.abs(strand.angle));
      }
      breeze = 0;
      paint();
      frame = seen && energy > .012 ? requestAnimationFrame(swing) : 0;
    }
    const wake = () => {
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(swing);
    };
    let laidOut = 0;
    new ResizeObserver(() => { if (laidOut !== wall.clientWidth) { laidOut = wall.clientWidth; arrange(); } }).observe(wall);
    if (calm.matches) return;
    // A sliver at the bottom of the first screen stays still.
    new IntersectionObserver(([entry]) => {
      const now = entry.intersectionRatio >= .45, arrived = now && !seen;
      seen = now;
      if (arrived) { strands.forEach((strand,index) => { strand.speed += Math.sin(index * 1.7) * 1.5 + .6; }); wake(); }
    },{threshold:[0,.45]}).observe(canvas);
    addEventListener('pointermove', event => {
      if (!seen || event.pointerType !== 'mouse') return;
      const box = canvas.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
      if (y < -10 || y > box.height) return;
      for (const strand of strands) {
        const reach = strand.length * bead + 26, tip = strand.x + Math.sin(strand.angle) * reach * .6;
        if (y < reach && Math.abs(x - tip) < 34) strand.speed += clamp(event.movementX,-28,28) * .075;
      }
      wake();
    },{passive:true});
    let height = scrollY;
    addEventListener('scroll', () => {
      const change = scrollY - height;
      height = scrollY;
      if (!seen) return;
      strands.forEach((strand,index) => { strand.speed += clamp(change,-60,60) * .011 * (index % 2 ? 1 : -1); });
      wake();
    },{passive:true});
  }

  /* A small label trails the cursor and says what a click will do. */
  function addCursorTag() {
    if (!mouse.matches || calm.matches) return;
    const tag = document.createElement('div');
    tag.className = 'cursor-tag';
    tag.setAttribute('aria-hidden','true');
    document.body.append(tag);
    let frame = 0, x = 0, y = 0, atX = 0, atY = 0, label = '';
    function follow() {
      atX += (x - atX) * .2;
      atY += (y - atY) * .2;
      const lean = clamp((x - atX) * .16,-12,12);
      tag.style.transform = `translate(${atX.toFixed(1)}px,${atY.toFixed(1)}px) rotate(${lean.toFixed(1)}deg)`;
      frame = Math.abs(x - atX) + Math.abs(y - atY) > .2 ? requestAnimationFrame(follow) : 0;
    }
    function read(target) {
      const next = target?.closest?.('button.akshata,.hero-actions') ? '' : target?.closest?.('[data-cursor]')?.dataset.cursor || '';
      if (next === label) return;
      if (next && !label) { atX = x; atY = y; }
      label = next;
      if (next) tag.textContent = next;
      tag.classList.toggle('shown',Boolean(next));
    }
    document.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      x = event.clientX;
      y = event.clientY;
      read(event.target);
      frame ||= requestAnimationFrame(follow);
    },{passive:true});
    document.addEventListener('pointerdown',() => tag.classList.add('pressed'),{passive:true});
    document.addEventListener('pointerup',() => tag.classList.remove('pressed'),{passive:true});
    document.documentElement.addEventListener('pointerleave',() => read(null));
    addEventListener('scroll',() => read(document.elementFromPoint(x,y)),{passive:true});
  }

  /* Covers tilt toward the cursor. The card keeps its hit area and only the picture turns. */
  function addTilt() {
    const content = document.getElementById('content');
    let card, frame = 0, x, y;
    const release = () => { card?.classList.remove('tilting'); card = undefined; };
    content.addEventListener('pointermove', event => {
      if (!mouse.matches || calm.matches || event.pointerType !== 'mouse') return;
      const next = event.target.closest('.event-card,.featured-album');
      if (next !== card) { release(); card = next; card?.classList.add('tilting'); }
      if (!card) return;
      x = event.clientX;
      y = event.clientY;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        if (!card) return;
        const box = card.getBoundingClientRect(), across = (x - box.left) / box.width, down = (y - box.top) / box.height;
        card.style.setProperty('--tilt-x',`${((.5 - down) * 5).toFixed(2)}deg`);
        card.style.setProperty('--tilt-y',`${((across - .5) * 6).toFixed(2)}deg`);
        card.style.setProperty('--pan-x',`${((.5 - across) * 12).toFixed(1)}px`);
        card.style.setProperty('--pan-y',`${((.5 - down) * 12).toFixed(1)}px`);
        card.style.setProperty('--shine-x',`${(across * 100).toFixed(1)}%`);
        card.style.setProperty('--shine-y',`${(down * 100).toFixed(1)}%`);
      });
    },{passive:true});
    content.addEventListener('pointerleave',release);
  }

  /* Shirorekha: the words and pearls hang from the headline, so they swing when brushed or when the page moves.
     A marigold walks along the line as the guest moves through the wedding. */
  function addShirorekha() {
    const bar = document.getElementById('rekha'), line = bar.querySelector('.rekha-line');
    const hung = [...bar.querySelectorAll('.rekha-word,.pearls')].map(node => ({node,light:node.classList.contains('pearls'),angle:0,speed:0}));
    const across = matchMedia('(max-width: 650px), (max-width: 900px) and (max-height: 500px) and (pointer: coarse)');
    let frame = 0, last = 0, places = [];
    const measure = () => {
      places = hung.map(({node}) => node.offsetLeft + node.offsetWidth / 2);
      bar.style.setProperty('--rekha-width',`${bar.scrollWidth}px`);
      walk();
    };
    function walk() {
      const room = across.matches ? bar.scrollWidth - bar.clientWidth : document.documentElement.scrollHeight - innerHeight;
      const gone = across.matches ? bar.scrollLeft : scrollY;
      line.style.setProperty('--walk',(.012 + .976 * clamp(room > 0 ? gone / room : 0,0,1)).toFixed(4));
    }
    function swing(now) {
      const step = Math.min(.032,(now - last) / 1000);
      last = now;
      let energy = 0;
      for (const item of hung) {
        item.speed += (-item.angle * (item.light ? 95 : 150) - item.speed * (item.light ? 2.6 : 5)) * step;
        item.angle += item.speed * step;
        energy = Math.max(energy,Math.abs(item.angle) + Math.abs(item.speed) * .06);
        item.node.style.setProperty('--swing',`${item.angle.toFixed(2)}deg`);
      }
      frame = energy > .05 ? requestAnimationFrame(swing) : 0;
    }
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(swing);
    };
    const push = (item, force) => { item.speed = clamp(item.speed + force * (item.light ? 1.7 : .55),-210,210); };
    measure();
    document.fonts?.ready.then(measure);
    new ResizeObserver(measure).observe(bar);
    let height = scrollY, slid = bar.scrollLeft;
    bar.addEventListener('scroll', () => {
      const change = bar.scrollLeft - slid;
      slid = bar.scrollLeft;
      if (across.matches) walk();
      if (calm.matches) return;
      for (const item of hung) push(item,clamp(change,-14,14) * 2.2);
      wake();
    },{passive:true});
    addEventListener('scroll', () => {
      const change = scrollY - height;
      height = scrollY;
      if (!across.matches) walk();
      if (calm.matches || across.matches && scrollY > 120) return;
      hung.forEach((item,index) => push(item,clamp(change,-26,26) * (index % 2 ? 1 : -1) * .5));
      wake();
    },{passive:true});
    bar.addEventListener('pointermove', event => {
      if (calm.matches || event.pointerType !== 'mouse') return;
      const x = event.clientX - bar.getBoundingClientRect().left + bar.scrollLeft;
      hung.forEach((item,index) => { if (Math.abs(places[index] - x) < (item.light ? 15 : 42)) push(item,clamp(event.movementX,-16,16) * 5); });
      wake();
    },{passive:true});
  }

  dropCloth();
  // Everything else waits until the first screen has been painted.
  const start = () => { for (const add of [addShirorekha,addAkshata,addParallax,addLeaningTitle,addToran,addCursorTag,addTilt]) add(); };
  if ('requestIdleCallback' in window) requestIdleCallback(start,{timeout:900});
  else setTimeout(start,200);
})();
