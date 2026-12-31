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
    const sprig = branch.querySelector('img');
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
    let bowlVisible = false;
    function beginDrops() {
      if (!bowlVisible || flight || reduced.matches) return;
      // Measure the flower tips only once the branch has settled into place.
      if (sprig && (getComputedStyle(sprig).opacity === '0' ||
          sprig.getAnimations().some(a => a.animationName === 'sprig-growth' && a.playState !== 'finished'))) return;
      dropFlower(0);
    }
    sprig?.addEventListener('animationend', beginDrops);
    const observer = new IntersectionObserver(entries => {
      bowlVisible = entries.at(-1).isIntersecting;
      if (!bowlVisible || reduced.matches) return stop();
      beginDrops();
    });
    function syncMotion() {
      observer.disconnect();
      bowlVisible = false;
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

  // Coordinates follow the original 1080 x 534 watercolor plates.
  // Keep repeated fine details in a single pen stroke per group.
  function venueDetails(evening) {
    const repeat = (n, draw) => Array.from({length:n}, (_,i) => draw(i)).join(' ');
    // Sweep outwards from the crown, with leaflets along each curved rib.
    const frond = (x,y,dx,dy,bend) => {
      const rib = `M${x} ${y}q${dx*.55} ${bend} ${dx} ${dy}`;
      return rib + repeat(10, i => {
        const t = (i + 2) / 13;
        const u = 1 - t;
        const px = x + dx * t * (1 + .1*u);
        const py = y + 2*u*t*bend + t*t*dy;
        const length = 9 + 20*Math.sin(t*Math.PI);
        return `M${Math.round(px)} ${Math.round(py)}q${Math.round(dx*.07)} 5 ${Math.round(dx*.1)} ${Math.round(length)}`;
      });
    };
    if (evening) return [
      // Hip tiles, veranda posts, steps and the gaps along the paving.
      repeat(20, i => `M${712+i*8} 213l${-94+i*5} 54`),
      'M710 214L657 269 M611 273H881 M616 276H881 M631 276V332H654V276 M677 276V330H707 M718 276V330 M727 275V331 M788 269V332 M798 271V331 M809 271V333 M829 271V331 M855 271V331 M705 331H817 M726 339H826 M773 278V330 M759 289H788 M561 511H742 M577 489H737 M598 468H738 M621 451H745 M733 369H775',
      // Timber pergola, stone bench and jasmine shrub on the path.
      'M438 251L581 270V263L450 242Z M485 258V390H495V260 M523 264V378H532V266 M427 401L502 388L531 391V399L457 412L427 409Z M442 411V437L456 442L467 438V411 M503 405V433L514 430V402 M786 504L791 469 M789 475Q750 494 737 467Q739 428 763 425Q776 394 797 404Q834 394 835 422Q856 430 837 456Q853 474 805 475L786 504',
      // Tall palm and individual leaf ribs arching over the lights.
      'M883 418Q894 431 921 420 M888 226C855 170 776 180 758 216Q769 165 848 183 M885 218Q871 120 780 121 M888 200Q849 89 756 99 M886 184Q881 81 801 30 M896 216Q890 88 972 57 M902 204Q922 101 990 96 M904 216Q957 157 1080 197 M916 245Q952 267 991 250 M922 281Q1018 350 1080 274',
      repeat(12, i => `M${882+i*1.3} ${240+i*15}q12 5 27 0`),
      frond(886,228,-144,-27,-99) + frond(894,222,89,-109,-85),
      frond(881,216,-143,-78,-122) + frond(902,225,87,-16,-60),
      // Cap, glass and stem of each of the path lights.
      [[584,398,470,9],[670,366,417,6],[730,345,376,4],[850,385,432,6]].map(([x,y,b,r]) =>
        `M${x-r} ${y}q${r} -3 ${2*r} 0V${b}h-${2*r}Z M${x-r} ${y+r*3}h${2*r}`).join(' ')
    ];
    return [
      // Tiled fan between the two ridge beams and the parallel eave courses.
      repeat(30, i => `M${775+i*2} 182L${659+i*10} 255`),
      repeat(7, i => `M${774-i*16} ${184+i*10}h${62+i*32}`),
      'M649 260H958L934 295H907 M652 265H952 M695 269H912 M735 273H874 M741 282H869 M805 156L782 176H829L805 156 M799 149Q805 142 811 149L805 160Z M448 325V361H486V325 M514 325V361H556V325 M585 325V361H620V325 M966 325V361H999V325 M1023 325V361H1060V325',
      // Carved capitals and plinths, recessed entry and risers.
      [704,724,882,901].map(x=>`M${x-7} 270h14l-3 11h-8Z M${x-5} 281V375h10V281 M${x-7} 379h14 M${x-8} 383h16`).join(' '),
      'M693 387H730 M694 411H727 M877 387H911 M880 411H912 M765 379V337Q760 317 778 313Q794 311 805 299Q814 310 831 313Q850 318 843 337V379 M738 288V382 M865 288V382 M641 418H692 M912 418H1080 M635 453L1080 453 M701 421L571 498 M896 420L998 502',
      // Coconut leaf ribs and the horizontal growth rings of both trunks.
      'M635 53Q559 1 515 93 M634 56Q557 68 527 145 M634 57Q613 96 598 172 M639 56Q693 43 729 134 M640 54Q705 4 751 31 M934 55Q883 13 795 51 M933 52Q847 43 812 102 M934 55Q892 67 892 150 M935 53Q970 55 1001 146 M936 53Q1029 45 1058 104 M936 50Q998 -17 1044 30',
      repeat(18, i => `M${631-i*.32} ${82+i*19}q6 3 11 0 M${927+i*.4} ${82+i*19}q7 4 13 0`),
      frond(634,56,-119,24,-55) + frond(638,53,135,23,-60),
      frond(933,54,-110,73,9) + frond(934,55,109,38,-30),
      frond(571,179,-54,24,-36) + frond(573,180,46,10,-27) + frond(1021,150,-48,23,-24)
    ];
  }

  function drawVenue(scene, painting) {
    const evening = scene.closest('.event').matches(':last-child');
    const strokes = evening ? [
      // Follow the two edges of the garden path towards the veranda.
      'M549 534Q592 457 670 426C733 401 825 388 749 358L747 351 M767 351C881 376 821 399 765 421Q712 453 757 534',
      'M605 269Q666 244 709 211L1020 211 M609 269L1080 269 M697 220H975 M665 239H980 M633 257H923',
      'M649 270V352H731 M667 271V351 M705 270V351 M743 270V337H818V270 M839 270V344 M729 343H828 M731 350H826',
      'M750 352L823 352 M974 0Q993 208 1014 366 M994 0Q1007 178 1037 380 M886 422L882 229Q891 220 903 227L919 421Z M609 272L645 286 M710 270V331H733V270 M690 271V332H666 M871 270V354',
      'M857 186Q824 113 734 132Q811 97 871 169 M882 207Q855 86 741 73Q851 52 887 155 M901 215Q923 112 1059 117 M911 218Q980 150 1080 170',
      'M826 211Q854 202 889 231Q906 234 923 216Q1002 262 1080 210 M911 240Q980 318 1080 232 M913 268Q1008 331 1080 269'
    ] : [
      // The finial leads into the tiled roof, pillars, doorway and steps.
      'M805 132V163Q737 218 647 253L678 290H932L962 253Q880 218 805 163 M649 255H959 M680 239H925 M713 221H895 M745 201H864 M774 179H836',
      'M393 248H465L498 261H664 M382 282H666 M421 324L445 301H680 M447 324H695 M956 260H1080 M957 284H1080 M949 301H1080 M950 324H1080',
      'M698 271H729V420H695V383H729 M705 279V378 M717 279V378 M880 270H910V420H877V382H910 M888 279V378 M901 279V378',
      'M754 383V324Q755 307 778 305Q795 304 805 291Q820 305 833 305Q853 308 853 324V383 M731 383H875L881 420H726Z M730 393H876 M729 404H878 M728 412H879 M744 377V318Q744 294 771 294L790 289H820L842 294Q866 294 866 318V377',
      'M615 440Q629 424 625 354Q627 176 632 53 M647 440Q635 422 640 349L639 51 M929 448Q939 428 932 339L927 49 M955 448Q942 420 945 340L941 51',
      'M635 57Q582 14 506 65Q547 2 633 47Q704 6 773 78 M634 56Q568 52 532 128 M934 54Q853 0 789 64 M935 54Q1014 23 1062 114 M933 56Q870 47 816 136'
    ];
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','venue-landscape venue-ink');
    svg.setAttribute('preserveAspectRatio','none');
    // Match object-fit: cover, including the off-centre mobile crop.
    const align = () => {
      const {width, height} = painting.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.max(width / 1080, height / 534);
      const [x,y] = getComputedStyle(painting).objectPosition.split(' ').map(parseFloat);
      const w = width / scale, h = height / scale;
      svg.setAttribute('viewBox',[(1080-w)*x/100,(534-h)*y/100,w,h].join(' '));
    };
    align();
    const resize = new ResizeObserver(align);
    resize.observe(painting);
    // Fine pen work follows the main outlines as the wash begins underneath.
    const strokeTime = 540;
    const stagger = 34;
    const colourStart = strokeTime + (strokes.length - 1) * stagger - 175;
    const trace = (d, delay, duration, detail = false) => {
      const path = document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d',d);
      path.setAttribute('pathLength','1');
      if (detail) path.setAttribute('class','venue-detail');
      path.style.animationDelay = delay + 'ms';
      path.style.animationDuration = duration + 'ms';
      svg.append(path);
    };
    strokes.forEach((d,i) => trace(d, i * stagger, strokeTime));
    venueDetails(evening).forEach((d,i) => trace(d, 145 + i * 35, 475, true));
    if (evening) {
      // Follow the lamps from the garden to the festoon strings.
      const bulbs = [[584,415],[850,395],[670,377],[730,351],[695,279],[741,281],
        [805,279],[857,278],[888,230],[916,222],[938,229],[968,238],[997,241],
        [1026,239],[1052,229],[1074,215]];
      bulbs.forEach(([x,y],i) => {
        const light = document.createElementNS(svg.namespaceURI,'circle');
        light.setAttribute('cx',x);
        light.setAttribute('cy',y);
        light.setAttribute('r',i < 4 ? 11 : 5);
        light.style.animationDelay = colourStart + 170 + i * 12 + 'ms';
        svg.append(light);
      });
    }
    scene.append(svg);
    // Animate only the paint and the individual foreground layers here.
    // Their transforms still belong to the scroll timeline.
    const enter = (layer, from, delay, duration, easing = 'cubic-bezier(.32,0,.24,1)') => layer.animate([from, {}], {
      delay, duration, easing, fill:'backwards'
    });
    const layers = [
      enter(painting, {opacity:0}, colourStart, 700, 'cubic-bezier(.28,.12,.28,1)'),
      enter(scene.querySelector('.venue-palms'), {opacity:0, translate:'0 5%'}, colourStart + 55, 570),
      enter(scene.querySelector('.venue-flowers'), {opacity:0, translate:'0 8%'}, colourStart + 125, 565)
    ];
    const fade = svg.animate([{opacity:1}, {opacity:0}], {
      delay:colourStart + 180, duration:640, easing:'ease-out', fill:'forwards'
    });
    const clearInk = () => {
      resize.disconnect();
      svg.remove();
    };
    fade.onfinish = clearInk;
    return () => {
      fade.cancel();
      layers.forEach(layer => layer.cancel());
      clearInk();
    };
  }

  function startVenueEntrances() {
    if (!window.ResizeObserver || !Element.prototype.animate) return;
    const section = main.querySelector('#the-day');
    if (!section) return;
    const scenes = section.querySelectorAll('.event .venue-scene');
    const active = new Map();
    function reset(scene) {
      active.get(scene)?.();
      active.delete(scene);
      scene.classList.toggle('awaiting-trace', !reduced.matches);
    }
    // Gate the first drawing on the whole page. The second venue still waits
    // for its own row to appear, so it never finishes below the fold.
    const entrances = new IntersectionObserver(entries => {
      for (const {target, isIntersecting, intersectionRatio} of entries) {
        if (!isIntersecting) {
          reset(target);
        } else if (intersectionRatio >= .08 && !active.has(target) && !reduced.matches) {
          target.classList.remove('awaiting-trace');
          active.set(target, drawVenue(target, target.querySelector('img.venue-landscape')));
        }
      }
    }, {threshold:[0, .08]});
    let pageEntrance;
    let entryTimer;
    const constrained = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
    function watchPage() {
      clearTimeout(entryTimer);
      pageEntrance?.disconnect();
      if (reduced.matches) return;
      const threshold = Math.min(1, innerHeight * .5 / section.getBoundingClientRect().height);
      const begin = () => scenes.forEach(scene => entrances.observe(scene));
      pageEntrance = new IntersectionObserver(entries => {
        for (const entry of entries) {
          clearTimeout(entryTimer);
          if (!entry.isIntersecting) {
            entrances.disconnect();
            scenes.forEach(reset);
          } else if (entry.intersectionRatio >= threshold) {
            // Let the garland finish settling before constructing the venue
            // paths. A quick reversal cancels the work before it starts.
            if (constrained) entryTimer = setTimeout(begin, 150);
            else begin();
          }
        }
      }, {threshold:[0, threshold]});
      pageEntrance.observe(section);
    }
    function sync() {
      entrances.disconnect();
      scenes.forEach(reset);
      watchPage();
    }
    sync();
    new ResizeObserver(watchPage).observe(section);
    reduced.addEventListener('change', sync);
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
    startVenueEntrances();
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
    const entranceReady = film && !reduced.matches ? window.prepareInvitationFilm?.(film) : null;
    const music = document.querySelector('#invitation-music[src]');
    const musicToggle = document.querySelector('.music-toggle');
    seal.disabled = true;
    action.setAttribute('role','status');
    action.textContent = 'Preparing your invitation';
    hint.textContent = 'Loading the artwork…';
    const lightData = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
    const images = [...document.querySelectorAll('.invite-gate img, #invitation-content img')];
    const selected = images.filter(img => !lightData || img.closest('.invite-gate, .cover'));
    let loaded = 0;
    const artwork = selected.map(async img => {
      const first = img.closest('.invite-gate, .cover');
      img.fetchPriority = first ? 'high' : 'low';
      img.loading = 'eager';
      if (first && img.decode) await img.decode().catch(() => {});
      if (!img.complete) await new Promise(resolve => {
        img.addEventListener('load', resolve, {once:true});
        img.addEventListener('error', resolve, {once:true});
      });
      loaded++;
      if (seal.disabled && !opening) hint.textContent = `Loading artwork · ${loaded} of ${selected.length}`;
    });
    if (music && !lightData) music.preload = 'auto';
    const artworkReady = Promise.allSettled(artwork);
    const unlock = () => {
      clearTimeout(deadline);
      if (!seal.disabled || opening) return;
      action.textContent = 'Open invitation';
      hint.textContent = 'Tap the handle, or slide right';
      seal.disabled = false;
    };
    // Deferred scripts and the scroll module have registered by this point.
    const deadline = setTimeout(unlock, 12000);
    document.addEventListener('DOMContentLoaded', async () => {
      await Promise.allSettled([artworkReady, document.fonts?.ready]);
      if (seal.disabled && !opening) hint.textContent = 'Loading the wedding films…';
      await Promise.allSettled([entranceReady, gate.garlandReady]);
      unlock();
    }, {once:true});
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
  // Decode later illustrations as their sections approach the viewport.
  if(gate && !gate.hidden)gate.addEventListener('invite-opened',prepareScenes,{once:true});
  else prepareScenes();
})();
