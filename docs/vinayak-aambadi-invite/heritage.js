(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gate = document.querySelector('.invite-gate');
  const main = document.querySelector('#invitation-content');
  let started = false;
  let coverRevealed = false;

  function dropOffset(branch, flower, {x, y}) {
    const sprig = branch.getBoundingClientRect();
    const end = flower.getBoundingClientRect();
    const dx = sprig.left + sprig.width * x - end.left - end.width / 2;
    const dy = sprig.top + sprig.height * y - end.top - end.height / 2;
    return {dx, dy, width: end.width};
  }

  function startTerraceFlowers() {
    const branch = document.querySelector('.terrace-frangipani');
    const landing = document.querySelector('.terrace-uruli');
    if (!branch || !landing || !landing.animate) return;
    const flowers = landing.querySelectorAll('span');
    const drops = [
      {x: .25, y: .87, turn: 135},
      {x: .38, y: .59, turn: -110},
      {x: .25, y: .87, turn: 215}
    ];
    const ripple = document.createElement('i');
    ripple.className = 'terrace-ripple';
    landing.append(ripple);
    let flight;
    let ring;
    function stop() {
      if (!flight) return;
      flight.onfinish = null;
      flight.cancel();
      ring.cancel();
      flight = null;
    }
    function dropFlower(index) {
      const flower = flowers[index];
      const origin = dropOffset(branch, flower, drops[index]);
      const turn = drops[index].turn + Math.random() * 80 - 40;
      const delay = flight ? 450 + Math.random() * 900 : 100;
      const fall = fallDuration(origin, false);
      const duration = fall + 1950;
      ripple.style.left = flower.offsetLeft + 'px';
      ripple.style.top = flower.offsetTop + 'px';
      ring = ripple.animate([
        {opacity: 0, transform: 'scale(.25)'},
        {offset: .15, opacity: .83},
        {opacity: 0, transform: 'scale(1.55)'}
      ], {duration: 960, delay: delay + fall, easing: 'ease-out'});
      flight = flower.animate(terraceFall(origin, turn, fall / duration), {duration, delay});
      flight.onfinish = () => dropFlower((index + 1) % flowers.length);
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.at(-1).isIntersecting || reduced.matches) return stop();
      if (!flight) dropFlower(0);
    });
    function syncMotion() {
      observer.disconnect();
      stop();
      if (!reduced.matches) observer.observe(landing);
    }
    syncMotion();
    reduced.addEventListener('change', syncMotion);
  }

  function fallDuration({dx, dy}, behind) {
    const travel = Math.hypot(dx, dy);
    return Math.max(1650, Math.min(4700, Math.sqrt(travel / 540) * (behind ? 3650 : 2850)));
  }

  // Sample the path once per flight. Air resistance limits the speed of descent.
  function fallingFlower({dx, dy, width}, turn, contact, behind = false) {
    const frames = [];
    const phase = turn * Math.PI / 180;
    const wind = Math.min(Math.abs(dy) * .06, width * 1.7);
    const flutter = 2 * Math.PI * (1.55 + Math.abs(turn) / 350);
    const drag = .12;
    const distance = t => t - drag * (1 - Math.exp(-t / drag));
    const scale = behind ? 1 : Math.min(1, 17 / width);
    for (let step = 0; step <= 48; step++) {
      const t = step / 48;
      const progress = distance(t) / distance(1);
      const gust = phase + flutter * t + .36 * Math.sin(t * Math.PI * 2);
      const envelope = Math.sin(Math.PI * progress);
      const drift = behind ? progress * (1.7 - .7 * progress) : progress * progress * (3 - 2 * progress);
      const sway = wind * envelope * (.82 * Math.sin(gust) + .32 * Math.sin(gust * .57));
      const x = dx * (1 - drift) + sway;
      const y = dy * (1 - progress + .014 * envelope * Math.sin(gust * 2));
      const size = scale + (1 - scale) * progress;
      const bank = envelope * 24 * Math.cos(gust);
      const tilt = .81 + .19 * Math.cos(2 * gust);
      const spin = turn * (.6 * t + .4 * progress) + 21 * envelope * Math.sin(gust);
      frames.push({
        offset: t * contact,
        opacity: Math.min(1, t * 15),
        transform: `translate(${x}px, ${y}px) rotate(${bank}deg) scale(${size}, ${size * tilt}) rotate(${spin}deg)`
      });
    }
    return frames;
  }

  function terraceFall(origin, turn, contact) {
    const drift = Math.sign(turn) * origin.width;
    const float = (time, x, y, angle, opacity) => ({
      offset: contact + (1 - contact) * time, opacity,
      transform: `translate(${x * drift}px, ${y * origin.width}px) rotate(0deg) scale(.88, .62) rotate(${angle}deg)`
    });
    return [
      ...fallingFlower(origin, turn, contact),
      float(.06, .03, .07, turn + 3, 1),
      float(.18, .1, -.025, turn + 8, 1),
      float(.34, .14, .015, turn + 11, 1),
      float(.68, .25, 0, turn + 15, .92),
      float(1, .32, .02, turn + 17, 0)
    ];
  }

  function courtyardFall(origin, turn, behind, descent) {
    const tilt = .58 + Math.sin(turn * Math.PI / 180) * .14;
    const slide = Math.sign(turn) * origin.width;
    const settle = (offset, x, y, angle, sy, opacity = 1) => ({
      offset, opacity,
      transform: `translate(${x * slide}px, ${y * origin.width}px) rotate(0deg) scale(1, ${sy}) rotate(${angle}deg)`
    });
    return [
      ...fallingFlower(origin, turn, descent * .92, behind),
      settle(.94 * descent, .045, -.075, turn + 4, .64),
      settle(.97 * descent, .085, -.025, turn + 7, tilt),
      settle(descent, .1, 0, turn + 8, tilt),
      settle(.95, .1, 0, turn + 8, tilt),
      settle(1, .1, 0, turn + 8, tilt, 0)
    ];
  }

  function startCourtyardFlowers() {
    const branch = document.querySelector('.finale-branch--far');
    const lower = document.querySelector('.finale-branch--near img');
    const landing = document.querySelector('.finale-blossoms');
    if (!branch || !lower || !landing || !landing.animate) return;

    // Positions on the rotated bougainvillea and the paving below the steps.
    const tips = {
      pink: {x: .31, y: .77},
      jasmine: {x: .51, y: .59},
      rose: {x: .57, y: .69},
      ivory: {x: .47, y: .55}
    };
    const drops = [
      {bloom: 'pink',    left: 88, depth: 14, size: 6.1, turn: 155},
      {bloom: 'jasmine', left: 24, depth: -43, size: 3.6, turn: -125},
      {bloom: 'rose',    left: 68, depth: 45, size: 6.9, turn: 255},
      {bloom: 'ivory',   left: 99, depth: -35, size: 3.1, turn: -145},
      {bloom: 'pink',    left: 16, depth: 20, size: 7.2, turn: 195},
      {bloom: 'jasmine', left: 79, depth: 23, size: 4.7, turn: -230},
      {bloom: 'rose',    left: 30, depth: -16, size: 3.8, turn: 120},
      {bloom: 'ivory',   left: 51, depth: 65, size: 5.3, turn: -170},
      {bloom: 'rose',    left: 93, depth: 39, size: 8.4, turn: 235},
      {bloom: 'pink',    left: 1, depth: -53, size: 3.7, turn: -185},
      {bloom: 'jasmine', left: 37, depth: 14, size: 4.2, turn: 125},
      {bloom: 'pink',    left: 83, depth: 69, size: 8.5, turn: -125},
      {bloom: 'ivory',   left: 97, depth: 6, size: 4.9, turn: 182},
      {bloom: 'rose',    left: 22, depth: 54, size: 7.8, turn: -290},
      {bloom: 'pink',    left: 61, depth: 9, size: 3.8, turn: 98},
      {bloom: 'jasmine', left: 74, depth: 34, size: 5.4, turn: -212}
    ];
    // Each bloom stays on the paving until its next flight, bounding the total.
    const interval = 1050;
    const cycle = drops.length * interval + 1100;
    const flowers = drops.map(({bloom, left, depth, size, turn}, index) => {
      const spot = document.createElement('span');
      spot.style.left = left + '%';
      spot.style.top = depth + '%';
      spot.style.width = size + '%';
      spot.style.setProperty('--rest-angle', turn + 'deg');
      spot.classList.toggle('behind-bench', depth < 0);
      const shadow = document.createElement('b');
      const flower = document.createElement('i');
      flower.dataset.bloom = bloom;
      spot.append(shadow, flower);
      landing.append(spot);
      const delay = index * interval + Math.min(index, 2) * 550 + Math.sin(index * 2.4) * 215;
      return {spot, flower, shadow, delay};
    });
    function pathsFor(index) {
      const {bloom, turn, depth} = drops[index];
      const origin = dropOffset(branch, flowers[index].spot, tips[bloom]);
      const descent = fallDuration(origin, depth < 0) / cycle;
      return {
        flight: courtyardFall(origin, turn, depth < 0, descent),
        shadow: [
          {offset: 0, opacity: 0},
          {offset: descent * .8, opacity: 0},
          {offset: descent * .92, opacity: 1},
          {offset: .95, opacity: 1},
          {offset: 1, opacity: 0}
        ]
      };
    }
    const resize = new ResizeObserver(() => {
      flowers.forEach(({flight, shade}, index) => {
        const paths = pathsFor(index);
        flight.effect.setKeyframes(paths.flight);
        shade.effect.setKeyframes(paths.shadow);
      });
    });
    function reset() {
      resize.disconnect();
      landing.getAnimations({subtree: true}).forEach(animation => animation.cancel());
    }
    lower.addEventListener('animationend', event => {
      if (event.animationName !== 'sprig-growth' || reduced.matches) return;
      reset();
      flowers.forEach((drop, index) => {
        const timing = {duration: cycle, delay: drop.delay, iterations: Infinity};
        const paths = pathsFor(index);
        drop.flight = drop.flower.animate(paths.flight, timing);
        drop.shade = drop.shadow.animate(paths.shadow, timing);
      });
      resize.observe(landing.closest('.finale'));
    });
    const observer = new IntersectionObserver(entries => {
      if (!entries.at(-1).isIntersecting) reset();
    });
    observer.observe(lower);
    reduced.addEventListener('change', reset);
  }

  // Older mobile browsers lack the CSS view timeline used in venues.css.
  function startVenueMotion() {
    if (CSS.supports('(animation-timeline: view()) and (animation-range: entry)')) return;
    const venues = main.querySelectorAll('.venue-scene');
    if (!venues.length) return;
    let frame = 0;
    function render() {
      frame = 0;
      const viewport = document.documentElement.clientHeight;
      for (const venue of venues) {
        const {top, height} = venue.getBoundingClientRect();
        if (top > viewport || top + height < 0) continue;
        const depth = (viewport - 2 * top - height) / (viewport + height / 2);
        venue.style.setProperty('--depth', Math.max(-1, Math.min(1, depth)));
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(render);
    }
    function sync() {
      if (reduced.matches) {
        removeEventListener('scroll', schedule);
        removeEventListener('resize', schedule);
        cancelAnimationFrame(frame);
        frame = 0;
        venues.forEach(venue => venue.style.removeProperty('--depth'));
      } else {
        addEventListener('scroll', schedule, {passive:true});
        addEventListener('resize', schedule);
        schedule();
      }
    }
    sync();
    reduced.addEventListener('change', sync);
  }

  function startScenes() {
    if (started) return;
    started = true;
    const observer = new IntersectionObserver(entries => entries.forEach(({target,isIntersecting}) => {
      target.classList.toggle('in-view', isIntersecting);
    }),{threshold:.08});
    // The lower sprig enters after the rest of the courtyard on a slow scroll.
    document.querySelectorAll('.scene, .finale-branch--near').forEach(layer=>observer.observe(layer));
    startTerraceFlowers();
    startCourtyardFlowers();
    startVenueMotion();
    if (reduced.matches || !window.gsap) return;

    const canopy = [...main.querySelectorAll('.canopy-plane > img')];
    // The flowers arrive from overhead as the doorway fades. A child transform
    // keeps this entrance separate from each parent's native scroll timeline.
    const canopyEntrance = gsap.fromTo(canopy,{opacity:0,y:-85,rotation:-1.5},{
      opacity:1,y:0,rotation:0,duration:1.65,
      delay:coverRevealed ? .25 : 0,stagger:.17,ease:'power2.out',
      clearProps:'opacity,transform'
    });

    // Reveal individual reading blocks, not whole tall sections: on phones the
    // illustration may enter much later than its heading. Keep native parallax
    // on the parent wrappers independent of these short, once-only entrances.
    const selector = [
      '.cover-copy > p', '.letter-copy > p', '.light-copy > p',
      '.memory-copy > p', '.closing-copy > p', '.closing-copy > a',
      '[data-words] > span', '[data-words] > i', '.fine-ornament',
      '.cover-couple img', '.letter-couple img', '.swing img', '.depth-asset > img'
    ].join(',');
    const items = [...main.querySelectorAll(selector)];
    const order = new Map(items.map((item,index)=>[item,index]));
    const nextStart = new WeakMap();
    const played = new WeakSet();
    const active = new Map();
    const clear = target => {
      active.get(target)?.kill();
      active.delete(target);
      gsap.set(target,{clearProps:'opacity,transform'});
    };
    const reveals = new IntersectionObserver(entries => {
      entries.sort((a,b)=>order.get(a.target)-order.get(b.target));
      for (const entry of entries) {
        const target = entry.target;
        // Fast scrolling and deep links must never leave earlier content hidden.
        if (entry.boundingClientRect.bottom <= 0) {
          clear(target);
          played.add(target);
          reveals.unobserve(target);
          continue;
        }
        if (!entry.isIntersecting || played.has(target)) continue;
        played.add(target);
        const section = target.closest('.scene');
        const now = performance.now()/1000;
        const arrival = coverRevealed && section.id==='top' ? .35 : .05;
        const at = Math.min(Math.max(now+arrival,nextStart.get(section)||0),now+2.8);
        nextStart.set(section,at+.30);
        const art = target.matches('.cover-couple img,.letter-couple img,.swing img,.depth-asset > img');
        const hanging = target.matches('.layer-festoon > img');
        active.set(target,gsap.to(target,{
          opacity:1,y:0,duration:hanging?1.5:art?1.05:.78,delay:at-now,
          ease:'power2.out',clearProps:'opacity,transform',
          onComplete:()=>active.delete(target)
        }));
      }
    },{threshold:0,rootMargin:'0px 0px -7% 0px'});
    // Content is visible by default if animation support is unavailable.
    gsap.set(items,{opacity:0,y:(_index,target)=>target.matches('.cover-couple img,.layer-festoon > img')?0:16});
    items.forEach(item=>reveals.observe(item));
    const showAll = () => {
      reveals.disconnect();
      items.forEach(clear);
      canopyEntrance.kill();
      gsap.set(canopy,{clearProps:'opacity,transform'});
    };
    reduced.addEventListener('change',event=>{if(event.matches)showAll();});
    // Keyboard users need an immediately visible destination, even mid-sequence.
    main.addEventListener('focusin',event=>{
      items.filter(item=>item===event.target||item.contains(event.target)).forEach(item=>{
        clear(item);played.add(item);reveals.unobserve(item);
      });
    });
  }
  // The invitation is fully usable without JS. Deep links bypass the entrance.
  if (gate && main && (!location.hash || location.hash==='#top')) {
    gate.hidden=false;
    main.inert=true;
    document.documentElement.classList.add('invitation-sealed');
    const seal=gate.querySelector('button');
    const action=gate.querySelector('.gate-action');
    const hint=gate.querySelector('.gate-hint');
    const film=gate.querySelector('.entrance-film');
    let opening=false;
    window.bindInvitationHandle?.({gate,button:seal});
    gate.classList.add('is-ready');
    if(film && !reduced.matches)window.prepareInvitationFilm?.(film);
    const music = document.querySelector('#invitation-music[src]');
    const musicToggle = document.querySelector('.music-toggle');
    function setMusicMuted(muted) {
      music.muted = muted;
      musicToggle.setAttribute('aria-pressed', String(muted));
    }
    function playMusic() {
      music.play().catch(() => setMusicMuted(true));
    }
    if (music && musicToggle) {
      musicToggle.addEventListener('click', () => {
        setMusicMuted(!music.muted);
        if (!music.muted && music.paused) playMusic();
      });
      music.addEventListener('error', () => { musicToggle.hidden = true; });
      music.addEventListener('ended', () => { musicToggle.hidden = true; });
    }
    seal.addEventListener('click',async()=>{
      if(opening || seal.disabled) return;
      opening=true;
      if (music && musicToggle && !music.error) {
        musicToggle.hidden = false;
        playMusic();
      }
      seal.disabled=true;
      action.textContent='Unlocking the doors';
      hint.textContent='Welcome to our celebration';
      coverRevealed=true;
      scrollTo({top:0,behavior:'instant'});
      gate.classList.add('opening');
      const unlocked=reduced.matches?Promise.resolve():new Promise(resolve=>setTimeout(()=>{
        action.textContent='Opening the doors';
        resolve();
      },880));
      let revealTimer;
      const finish=()=>{
        if(gate.hidden) return;
        clearTimeout(revealTimer);
        gate.hidden=true;
        main.classList.remove('film-arrival');
        main.inert=false;
        document.documentElement.classList.remove('invitation-sealed');
        gate.dispatchEvent(new Event('invite-opened'));
        const title=document.querySelector('#names');
        title.setAttribute('tabindex','-1');
        title.focus({preventScroll:true});
      };
      const revealFromFilm=()=>{
        startScenes();
        if(reduced.matches){finish();return;}
        // Browsers may suspend animation frames in a background/occluded tab.
        // Releasing focus and scrolling must not depend on that animation clock.
        revealTimer=setTimeout(finish,1500);
        gate.classList.add('film-revealing');
        main.classList.add('film-arrival');
      };
      if(window.playInvitationEntrance && await window.playInvitationEntrance({gate,reduced,reveal:revealFromFilm,unlocked})) return;
      await unlocked;
      // The same stationary reveal also covers reduced motion, absent media,
      // and browsers without the animation library. Never zoom the hero crop.
      revealFromFilm();
    });

  } else startScenes();
  const prepare=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
    if(!isIntersecting)return;
    target.querySelectorAll('img[loading="lazy"]').forEach(img=>{
      img.loading='eager';img.decode?.().catch(()=>{});
    });
    prepare.unobserve(target);
  }),{rootMargin:'600px 0px'});
  const prepareScenes=()=>document.querySelectorAll('.letter,.memory,.celebrations,.closing').forEach(section=>prepare.observe(section));
  // Avoid large illustration decodes competing with the entrance film.
  if(gate && !gate.hidden)gate.addEventListener('invite-opened',prepareScenes,{once:true});
  else prepareScenes();
})();
