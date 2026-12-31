import {FramePlayhead} from './frame-playhead.mjs?v=20261024-direct';

/* Follow the scroll at display refresh rate. Only the garland scene eases fast swipes. */
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const economical = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
const clamp = value => Math.max(0, Math.min(1, value));
const close = image => image.close?.();
const manifests = new Map();
const debug = new URLSearchParams(location.search).has('film-debug');

// Keep the middle of the gesture focused on placing the garland.
function garlandProgress(progress) {
  // Spread the final movement across the second half of the swipe.
  // Ramp up gradually, then hold a steady rate through the last quarter.
  const tail = Math.max(0, progress - .45);
  const ramp = Math.min(.3, tail);
  const finish = (ramp * ramp / .6 + tail - ramp) / .4;
  return .68 * progress + .065 * (1 - (1 - progress) ** 9) + .255 * finish;
}

function manifestAt(url) {
  if (!manifests.has(url)) manifests.set(url, fetch(url, {cache:'force-cache'}).then(response => {
    if (!response.ok) throw Error('Film unavailable');
    return response.json();
  }).catch(error => {manifests.delete(url); throw error;}));
  return manifests.get(url);
}

if (!economical) document.querySelectorAll('.scroll-world[data-manifest]').forEach(stage => {
  const canvas = stage.querySelector('canvas');
  const layered = stage.hasAttribute('data-motion-plate');
  const ctx = canvas?.getContext('2d', {alpha:layered});
  if (!ctx) return;
  const phone = matchMedia('(max-width:700px)');
  // Keep the small compressed film, rather than downloading the same atlas again
  // whenever a quick swipe leaves the decoded window. Only three atlases are decoded.
  const cache = new Map(), pending = new Map(), failures = new Map();
  const compressed = new Map(), downloads = new Map();
  const previews = new Map(), previewFailures = new Set();
  let previewBusy = false;
  const scene = stage.closest('.scene');
  const isChapter = stage.dataset.world === 'chapter';
  const artImage = layered ? stage.querySelector('.world-poster img') : null;
  let config, playhead, epoch = 0, active = false, raf = 0, last = 0;
  let target = 0, width = 0, height = 0, lastWidth = innerWidth, direction = 1;
  let video, filmController, soughtFrame = -1;
  // A bounded window of native-size frames for sub-frame scrolling and reversals.
  const decoded = new Map();
  let lastDestination = 0, stride = 1;
  let motionPosition, filteredGoal, previousGoal, pace = 0;
  function followSwipe(goal, elapsed) {
    if (motionPosition === undefined) {
      motionPosition = filteredGoal = previousGoal = goal;
      pace = 0;
    }
    // Touch events can arrive in batches. Two short filters distribute the
    // movement over refreshes without imposing a minimum jump per refresh.
    const dt = elapsed > 80 ? 16.67 : Math.max(1, Math.min(35, elapsed));
    const previous = motionPosition;
    // Average successive samples to cancel the alternating long/short steps
    // of a 30 Hz input stream on a 60 Hz display. Never coast past a reversal.
    const bound = value => Math.min(Math.max(previous, goal), Math.max(Math.min(previous, goal), value));
    const sample = bound((previousGoal + goal) / 2);
    previousGoal = goal;
    const alpha = 1 - Math.exp(-dt / 21);
    filteredGoal = bound(filteredGoal);
    filteredGoal += (sample - filteredGoal) * alpha;
    motionPosition += (filteredGoal - previous) * alpha;
    if (Math.abs(goal - motionPosition) < .04) motionPosition = filteredGoal = goal;
    else schedule();
    // Estimate speed in source frames per second, independent of display Hz.
    pace += (Math.abs(motionPosition - previous) * 1000 / dt - pace) * (1 - Math.exp(-dt / 48));
    return motionPosition;
  }
  const windowSize = 8;
  // The phone's toolbar can change innerHeight during a single gesture.
  // Use one scroll range until the viewport width changes.
  let chapterHeight = innerHeight;
  let needsPaint = true, retryTimer = 0, releaseTimer = 0;
  const schedule = () => {
    if (!raf && active && !document.hidden && !preference.matches) raf = requestAnimationFrame(paint);
  };
  function measure() {
    const rect = stage.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, phone.matches && !isChapter ? 1.25 : 1.5);
    width = Math.max(1, Math.round(rect.width * ratio));
    height = Math.max(1, Math.round(rect.height * ratio));
    if (artImage && config?.plate && rect.width && rect.height) {
      // Match the poster and animated tiles to the same art-directed frame.
      const art = artImage.getBoundingClientRect();
      const {width: sourceWidth, height: sourceHeight} = config.plate;
      const fit = getComputedStyle(artImage).objectFit === 'cover' ? Math.max : Math.min;
      const scale = fit(art.width/sourceWidth, art.height/sourceHeight);
      const fittedWidth = sourceWidth * scale, fittedHeight = sourceHeight * scale;
      const x = art.left - rect.left + (art.width - fittedWidth) / 2;
      const y = art.bottom - rect.top - fittedHeight;
      // Match the 720p movie (or the fallback motion crop) to the poster.
      const plate = config.plate;
      width = video ? sourceWidth : config.width;
      height = video ? sourceHeight : config.height;
      Object.assign(canvas.style, {
        inset: 'auto',
        left: (x + (video ? 0 : plate.x * scale)) + 'px',
        top: (y + (video ? 0 : plate.y * scale)) + 'px',
        width: (width * scale) + 'px',
        height: (height * scale) + 'px'
      });
    }
    stage.style.setProperty('--world-inset', Math.max(0, (rect.height - rect.width * 16 / 9) / 2) + 'px');
    if (canvas.width !== width || canvas.height !== height) {
      // Resizing clears an opaque canvas to black. Keep the poster visible until
      // a frame for the new dimensions has actually been painted.
      stage.classList.remove('world-painted');
      canvas.width = width; canvas.height = height; needsPaint = true;
    }
  }
  function update() {
    if (!active) return;
    const before = target;
    if (stage.dataset.world === 'page') {
      const range = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      target = range-scrollY < 1 ? 1 : scrollY < .5 ? 0 : clamp(scrollY/range);
    } else {
      const rect = scene.getBoundingClientRect();
      if (isChapter && layered) {
        // Hold the opening frame until the chapter's top reaches mid-screen.
        const start = chapterHeight / 2;
        const scrollDistance = Math.min(chapterHeight * .92 * 1.15, start + rect.height);
        const progress = scrollDistance > 0 ? clamp((start - rect.top) / scrollDistance) : 0;
        target = garlandProgress(progress);
      } else if (isChapter) {
        // Play the exchange while its lower-right action is still in view.
        const lead = innerHeight * .08;
        target = clamp((lead - rect.top) / (lead + rect.height * .5));
      } else {
        target = clamp((innerHeight - rect.top) / (innerHeight + rect.height));
      }
    }
    if (target !== before) {
      direction = target > before ? 1 : -1;
      schedule();
    }
  }
  function trimCache() {
    if (!playhead || !config) return;
    const current = Math.floor(target*(config.frames-1) / config.perSheet);
    const keys = [...cache.keys()].sort((a,b) => Math.abs(b-current)-Math.abs(a-current));
    for (const key of keys) if (cache.size > 3 && key !== current) {
      close(cache.get(key)); cache.delete(key);
    }
  }
  function filmBlob(index, priority = 'low') {
    if (compressed.has(index)) return Promise.resolve(compressed.get(index));
    if (downloads.has(index)) return downloads.get(index).promise;
    const generation = epoch, controller = new AbortController();
    const task = {controller};
    task.promise = (async () => {
      // Both guest entry points share the film sheets beside this module.
      const response = await fetch(new URL(config.sheets[index], import.meta.url), {cache:'force-cache', priority, signal:controller.signal});
      if (!response.ok) throw Error('Film frames unavailable');
      const blob = await response.blob();
      if (generation === epoch) {compressed.set(index, blob); warmPreviews();}
      return blob;
    })().finally(() => {if (downloads.get(index) === task) downloads.delete(index);});
    downloads.set(index, task);
    return task.promise;
  }
  async function warmPreviews() {
    if (layered || previewBusy || !config || !active || document.hidden || preference.matches || !('createImageBitmap' in window)) return;
    const current = Math.floor(target*(config.frames-1)/config.perSheet);
    const index = [...compressed.keys()].filter(index => !previews.has(index) && !previewFailures.has(index))
      .sort((a,b) => Math.abs(a-current)-Math.abs(b-current))[0];
    if (index === undefined) return;
    const generation = epoch, film = config;
    const previewWidth = phone.matches ? (isChapter ? 224 : 160) : (isChapter ? 360 : 284);
    const tileWidth = Math.min(film.width, previewWidth);
    const tileHeight = Math.round(tileWidth*film.height/film.width);
    previewBusy = true;
    try {
      // A complete lightweight tier makes distant frames immediately drawable.
      // Full detail replaces it at the SAME position, without a playback queue.
      const image = await createImageBitmap(compressed.get(index), {
        resizeWidth:tileWidth*film.columns,
        resizeHeight:tileHeight*Math.ceil(film.perSheet/film.columns),
        resizeQuality:isChapter?'medium':'low'
      });
      if (generation !== epoch) {close(image); return;}
      previews.set(index, {image,width:tileWidth,height:tileHeight});
      if (debug) canvas.dataset.preparedSheets = String(previews.size);
      needsPaint = true; schedule();
    } catch {
      if (generation === epoch) previewFailures.add(index);
      // Full-detail decoding remains available on unsupported browsers.
    }
    finally {
      if (generation === epoch) {previewBusy = false; warmPreviews();}
    }
  }
  // The 720p film has a keyframe every four frames to bound mobile seek work.
  // One seek in flight, no queue. On completion sample the latest scroll target.
  // The local blob gives the phone random access without network range requests.
  let preparedFilm;
  function downloadFilm(src, priority, signal) {
    return fetch(new URL(src, import.meta.url), {priority, cache:'force-cache', signal})
      .then(response => {
        if (!response.ok) throw Error('Film unavailable');
        return response.blob();
      });
  }
  async function attachVideo(film, generation) {
    const player = document.createElement('video');
    player.muted = true;
    player.playsInline = true;
    player.preload = 'auto';
    if (!player.canPlayType('video/mp4; codecs="avc1.64001f"')) return;
    filmController = new AbortController();
    const warm = preparedFilm;
    preparedFilm = undefined;
    const blob = warm?.src === film.video.src ? await warm.download :
      await downloadFilm(film.video.src, 'high', filmController.signal);
    if (generation !== epoch) return;
    video = player;
    const useSheets = () => {
      if (player !== video) return;
      detachVideo();
      // The fallback sheets contain just the original source poses.
      config = film;
      playhead = new FramePlayhead(film.frames, target*(film.frames-1));
      measure();
      needsPaint = true;
      schedule();
    };
    player.onerror = useSheets;
    player.onloadeddata = () => {
      if (player.videoWidth !== film.plate.width || player.videoHeight !== film.plate.height) {
        useSheets();
        return;
      }
      schedule();
    };
    player.onseeked = () => {
      if (player !== video || player.seeking || player.readyState < 2) return;
      const frame = soughtFrame;
      if (frame < 0 || !active || preference.matches) return;
      const position = lastDestination;
      const delta = position - frame;
      const closer = Math.abs(delta) < Math.abs(position - playhead.position);
      const canAdvance = frame > 0 && closer && canPresentPose(frame, position);
      // A very fast swipe can outrun the window. Show useful progress without
      // evicting nearby poses for a frame that's already far behind.
      if (Math.abs(delta) > 12 || (stride > 2 && Math.abs(delta) > 1)) {
        if (canAdvance) presentFrame(player, frame);
      } else if (!decoded.has(frame)) {
        let tile;
        if (decoded.size >= windowSize) {
          const far = [...decoded.keys()].reduce((a,b) => Math.abs(a-position) > Math.abs(b-position) ? a : b);
          tile = decoded.get(far);
          decoded.delete(far);
        } else {
          tile = document.createElement('canvas');
          tile.width = width;
          tile.height = height;
        }
        tile.getContext('2d', {alpha:false}).drawImage(player, 0, 0);
        decoded.set(frame, tile);
        if (position > 0 && position !== playhead.position && !blendMovingPose(position) && canAdvance) {
          presentFrame(tile, frame);
        }
      }
      schedule();
    };
    if (window.VideoDecoder && window.Worker) {
      try {
        startWorker(player, blob, film);
        return;
      } catch {
        if (worker) stopWorker();
      }
    }
    player.src = URL.createObjectURL(blob);
  }
  let worker, watchdog, lastRequest = '';
  let wanted = new Set();
  let lateRefreshes = 0;
  const lowMemory = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  let keyOnly = false;
  let slowFrames = 0;
  function stopWorker() {
    clearTimeout(watchdog);
    watchdog = 0;
    worker?.terminate();
    worker = undefined;
    lastRequest = '';
    keyOnly = false;
    slowFrames = 0;
    lateRefreshes = 0;
    wanted.clear();
    for (const frame of decoded.values()) frame.close();
    decoded.clear();
  }
  function startWorker(player, blob, film) {
    const fallback = () => {
      if (video !== player || !worker) return;
      stopWorker();
      if (debug) canvas.dataset.decoder = 'native';
      player.src = URL.createObjectURL(blob);
    };
    worker = new Worker(new URL('./garland-worker.js?v=3', import.meta.url));
    const current = worker;
    worker.onerror = fallback;
    // Loading the worker and checking codec support can take longer than
    // decoding a frame. Give startup its own deadline.
    watchdog = setTimeout(fallback, 4000);
    worker.onmessage = ({data}) => {
      if (worker !== current) {
        data.frames?.forEach(close);
        return;
      }
      if (data.failed) return fallback();
      if (data.ready) {
        clearTimeout(watchdog);
        watchdog = 0;
        if (debug) canvas.dataset.decoder = 'worker';
        schedule();
        return;
      }
      const {start, frames} = data;
      if (frames.some(frame => frame.displayWidth !== film.plate.width || frame.displayHeight !== film.plate.height)) {
        frames.forEach(close);
        return fallback();
      }
      if (!wanted.has(start)) {
        frames.forEach(close);
        return;
      }
      frames.forEach((frame, offset) => {
        const index = data.index ?? start + offset;
        if (decoded.has(index)) frame.close();
        else decoded.set(index, frame);
      });
      clearTimeout(watchdog);
      watchdog = 0;
      if (needsPaint || playhead.position !== lastDestination) schedule();
    };
    worker.postMessage({blob, film:film.video, batchFrames:lowMemory});
  }

  function prepareFrames(position, step) {
    const center = Math.floor(position / 4) * 4;
    const sign = direction * 4;
    // Reduce speculative decoding under pressure. Always include the group
    // containing the upper neighbour, even when scrubbing backwards.
    // When swiping quickly on constrained devices, request only independently
    // decodable poses. Return to all four samples as the gesture slows.
    const moving = position !== target * (config.frames - 1);
    // Keep sparse sampling stable across uneven refresh intervals.
    if (!moving) keyOnly = false;
    else if (step > 0) keyOnly = (lowMemory || slowFrames >= 3 || keyOnly) && pace >= (keyOnly ? 125 : 220);
    const groups = [center, center + sign];
    if (keyOnly) {
      groups.push(center + 2 * sign, center + 3 * sign);
      if (sign < 0) groups.push(center + 4);
    } else if (sign < 0) {
      // Free stale decoder surfaces before asking for earlier frames. Only
      // the first frame of the higher group can contribute to this blend.
      if (Math.ceil(position) === center + 4) groups.push(center + 4);
    } else if (lateRefreshes < 3 && !lowMemory) {
      groups.push(center - sign);
      if (step >= 1 && navigator.deviceMemory > 4) groups.push(center + 2 * sign);
    }
    const valid = groups.filter(i => i >= 0 && i < config.frames);
    const key = (keyOnly ? 'keys:' : 'all:') + valid.join(',');
    if (key !== lastRequest) {
      wanted = new Set(valid);
      for (const [index, frame] of decoded) {
        if (!wanted.has(index - index % 4)) {
          frame.close();
          decoded.delete(index);
        }
      }
      const missing = valid.filter(start => {
        if (keyOnly) return !decoded.has(start);
        for (let i = start; i < Math.min(start + 4, config.frames); i++) {
          if (!decoded.has(i)) return true;
        }
        return false;
      });
      worker.postMessage({groups:missing, keyOnly});
      lastRequest = key;
    }
    if (keyOnly ? decoded.has(center) : decoded.has(Math.floor(position)) && decoded.has(Math.ceil(position))) {
      clearTimeout(watchdog);
      watchdog = 0;
    } else if (!watchdog) {
      watchdog = setTimeout(worker.onerror, 1200);
    }
  }
  function detachVideo() {
    if (worker) stopWorker();
    filmController?.abort();
    filmController = undefined;
    if (video) {
      video.onloadeddata = video.onseeked = video.onerror = null;
      URL.revokeObjectURL(video.src);
      video.removeAttribute('src');
      video.load();
      video = undefined;
    }
    decoded.forEach(tile => {tile.width = tile.height = 0;});
    decoded.clear();
    soughtFrame = -1;
    lastDestination = 0;
    stride = 1;
  }
  function presentFrame(image, position, next, blend = position - Math.floor(position)) {
    ctx.drawImage(image, 0, 0);
    if (next) {
      ctx.globalAlpha = blend;
      ctx.drawImage(next, 0, 0);
      ctx.globalAlpha = 1;
    }
    playhead.commit(position);
    needsPaint = false;
    if (!stage.classList.contains('world-painted')) stage.classList.add('world-painted');
    if (debug) {
      canvas.dataset.frame = String(Math.round(position));
      canvas.dataset.detail = 'full';
      canvas.dataset.position = String(position);
    }
  }
  // The nearest whole frame can be just past the resting point. Wait for
  // both neighbours there so the final blend never steps back across it.
  function canPresentPose(frame, destination) {
    const delta = frame - playhead.position;
    const goal = target * (config.frames - 1);
    return (goal - frame) * delta >= 0 &&
           (Math.round(destination) - frame) * delta >= 0;
  }
  // Blend the nearest available poses, at most one keyframe interval apart.
  function blendMovingPose(position) {
    if (motionPosition === target * (config.frames - 1)) return false;
    let low = -Infinity, high = Infinity;
    for (const index of decoded.keys()) {
      if (index <= position && index > low) low = index;
      if (index >= position && index < high) high = index;
    }
    if (high - low > (keyOnly ? 4 : 3) || high === low) return false;
    presentFrame(decoded.get(low), position, decoded.get(high), (position - low) / (high - low));
    return true;
  }
  function scrubVideo(destination) {
    const first = Math.floor(destination);
    const second = Math.ceil(destination);
    const nearest = Math.round(destination);
    const before = decoded.get(first);
    const after = decoded.get(second);
    const step = Math.abs(destination - lastDestination);
    if (step > 0) stride = Math.max(1, Math.min(4, Math.round(step)));
    lastDestination = destination;
    if (debug) canvas.dataset.target = destination.toFixed(3);

    if (destination === 0) {
      stage.classList.remove('world-painted');
      canvas.dataset.frame = '0';
      if (debug) canvas.dataset.position = '0';
      playhead.commit(0);
      needsPaint = false;
    } else if (before && after && (needsPaint || playhead.position !== destination)) {
      presentFrame(before, destination, first === second ? null : after);
    } else if (worker && (!before || !after) && destination !== playhead.position) {
      if (!blendMovingPose(destination)) {
        let closest = playhead.position;
        for (const index of decoded.keys()) {
          if (index > 0 && canPresentPose(index, destination) &&
              Math.abs(index - destination) < Math.abs(closest - destination)) closest = index;
        }
        if (closest !== playhead.position) presentFrame(decoded.get(closest), closest);
      }
    } else if ((!before || !after) && decoded.has(nearest) && canPresentPose(nearest, destination) &&
               (needsPaint || Math.abs(destination-nearest) < Math.abs(destination-playhead.position))) {
      presentFrame(decoded.get(nearest), nearest);
    }
    if (worker) {
      if (step > 0) {
        lateRefreshes = Math.max(0, Math.min(6, lateRefreshes + (before && after ? -1 : 1)));
      }
      prepareFrames(destination, step);
      return;
    }
    if (video.seeking || video.readyState < 2) return;
    // First get the precise scroll position. During a fling look ahead by
    // the actual frame step, with space behind the finger for a reversal.
    const ahead = direction * stride;
    const moving = step >= 1 && step <= 3 && destination !== target * (config.frames - 1);
    const leading = direction > 0 ? second : first;
    const candidates = [moving ? leading : nearest, nearest, first, second, nearest+ahead, nearest+direction,
      nearest-direction, nearest+2*direction, nearest-2*direction, nearest+3*direction];
    const next = candidates.find(i => i >= 0 && i < config.frames && !decoded.has(i));
    if (next === undefined) return;
    soughtFrame = next;
    video.currentTime = (next + .5) / config.video.fps;
  }
  function warmFilm() {
    if (!active || !config || document.hidden || preference.matches) return;
    const current = Math.floor(target*(config.frames-1)/config.perSheet);
    const candidates = config.sheets.map((_,index) => index).sort((a,b) => {
      const distance = index => Math.abs(index-current) + (Math.sign(index-current) === direction ? 0 : .5);
      return distance(a)-distance(b);
    });
    // Background transfers are bounded and lower priority than the visible frame.
    for (const index of candidates) {
      if (downloads.size >= 2) break;
      if (compressed.has(index) || downloads.has(index) || (failures.get(index)?.until || 0) > performance.now()) continue;
      const generation = epoch;
      filmBlob(index).catch(() => {
        if (generation === epoch) failures.set(index, {count:1,until:performance.now()+2000});
      }).finally(() => {if (generation === epoch) warmFilm();});
    }
  }
  function request(index, priority = 'low') {
    if (!config || index < 0 || index >= config.sheets.length || cache.has(index) || pending.has(index)) return;
    if ((failures.get(index)?.until || 0) > performance.now() || pending.size >= 2) return;
    const generation = epoch;
    const task = {}; pending.set(index, task);
    (async () => {
      const blob = await filmBlob(index, priority);
      if (generation !== epoch || preference.matches || task.cancelled) return;
      let image;
      if ('createImageBitmap' in window) image = await createImageBitmap(blob);
      else {
        const objectURL = URL.createObjectURL(blob);
        try {image = new Image(); image.src = objectURL; await image.decode();}
        finally {URL.revokeObjectURL(objectURL);}
      }
      if (generation !== epoch || preference.matches || task.cancelled) {close(image); return;}
      cache.set(index, image); failures.delete(index); trimCache(); needsPaint = true;
    })().catch(error => {
      if (generation === epoch && !task.cancelled && error.name !== 'AbortError') {
        const count = (failures.get(index)?.count || 0) + 1;
        failures.set(index, {count, until:performance.now() + Math.min(15000, 1000 * 2 ** count)});
        clearTimeout(retryTimer);
        if (count < 4) retryTimer = setTimeout(schedule, Math.min(15000, 1000 * 2 ** count));
      }
    }).finally(() => {
      if (pending.get(index) === task) pending.delete(index);
      if (generation === epoch) schedule();
    });
  }
  function available(position) {
    const first = Math.floor(position), second = Math.min(config.frames-1, Math.ceil(position));
    const a = Math.floor(first / config.perSheet), b = Math.floor(second / config.perSheet);
    request(a, 'high');
    if (a !== b) request(b, 'high');
    return (cache.has(a) || previews.has(a)) && (cache.has(b) || previews.has(b));
  }
  function drawFrame(frame, alpha) {
    const sheet = Math.floor(frame / config.perSheet);
    const detailed = cache.has(sheet);
    const preview = previews.get(sheet);
    const image = detailed ? cache.get(sheet) : preview.image;
    const tileWidth = detailed ? config.width : preview.width;
    const tileHeight = detailed ? config.height : preview.height;
    const local = frame % config.perSheet;
    const scale = (phone.matches ? Math.min : Math.max)(width/config.width, height/config.height);
    const w = layered ? width : config.width * scale;
    const h = layered ? height : config.height * scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(image, (local%config.columns)*tileWidth, Math.floor(local/config.columns)*tileHeight,
      tileWidth, tileHeight, (width-w)/2, (height-h)/2, w, h);
  }
  function paint(now) {
    raf = 0;
    if (!config || !active || document.hidden || preference.matches) return;
    const elapsed = now - (last || now-16.667); last = now;
    const goal = target*(config.frames-1);
    const destination = layered ? followSwipe(goal, elapsed) : goal;
    if (debug && layered) canvas.dataset.goal = goal.toFixed(3);
    if (worker && destination !== lastDestination) {
      slowFrames = Math.max(0, Math.min(8, slowFrames + (elapsed > 24 && elapsed < 100 ? 1 : -1)));
    }
    if (video) return scrubVideo(destination);
    const travelDirection = Math.sign(destination-playhead.position) || direction;
    const currentSheet = Math.floor(destination/config.perSheet);
    const neighbourSheet = Math.floor(Math.ceil(destination)/config.perSheet);
    const keep = new Set([currentSheet, neighbourSheet, currentSheet+travelDirection]);
    pending.forEach((task,index) => {
      if (!keep.has(index)) {task.cancelled = true; pending.delete(index);}
    });
    const proposed = playhead.next(destination, elapsed);
    const ready = available(proposed);
    if (ready && (needsPaint || proposed !== playhead.position)) {
      playhead.commit(proposed);
      const frame = Math.floor(proposed), blend = proposed-frame;
      if (layered) {
        ctx.clearRect(0,0,width,height);
        drawFrame(frame, 1-blend);
        if (blend > 0) {
          // Add the two weighted transparent frames over the permanent cloth plate.
          ctx.globalCompositeOperation = 'lighter';
          drawFrame(frame+1, blend);
          ctx.globalCompositeOperation = 'source-over';
        }
      } else {
        ctx.fillStyle = '#24101e'; ctx.fillRect(0,0,width,height);
        drawFrame(frame, 1);
        if (blend > 0) drawFrame(frame+1, blend);
      }
      ctx.globalAlpha = 1;
      needsPaint = false;
      stage.classList.add('world-painted'); canvas.dataset.frame = String(frame);
      if (debug) {
        canvas.dataset.detail = cache.has(currentSheet) && cache.has(neighbourSheet) ? 'full' : 'preview';
        canvas.dataset.target = destination.toFixed(3);
        const trace = (canvas.dataset.trace || '').split(',').filter(Boolean);
        if (Number(trace.at(-1)) !== frame || !trace.length) trace.push(String(frame));
        canvas.dataset.trace = trace.slice(-512).join(',');
      }
    }
    request(currentSheet + travelDirection);
    warmFilm();
    warmPreviews();
    trimCache();
    // Stop here. Only fresh scroll/resize input or a completed decoder may repaint.
  }
  function release() {
    motionPosition = undefined;
    epoch++;
    if (raf) cancelAnimationFrame(raf); raf = 0; last = 0;
    pending.forEach(task => {task.cancelled = true;}); pending.clear();
    downloads.forEach(task => task.controller.abort()); downloads.clear(); compressed.clear();
    previews.forEach(preview => close(preview.image)); previews.clear(); previewFailures.clear(); previewBusy = false;
    cache.forEach(close); cache.clear(); failures.clear();
    detachVideo();
    clearTimeout(retryTimer); config = undefined;
    // Retain canvas pixels to avoid flashing an old poster when revisiting.
  }
  async function configure(reset = false) {
    if (preference.matches) return;
    const previousPosition = !reset && !layered && playhead ? playhead.position : null;
    update(); const initialTarget = target;
    release(); const generation = epoch;
    try {
      const manifest = await manifestAt(stage.dataset.manifest);
      if (generation !== epoch || preference.matches) return;
      const film = phone.matches ? manifest.mobile : manifest.desktop;
      if (layered && film.video) {
        try {await attachVideo(film, generation);} catch {if (generation === epoch) detachVideo();}
        if (generation !== epoch || preference.matches) return;
      }
      // Interpolated video and fallback sheets share normalized scroll progress.
      config = video && film.video.frames ? {...film, frames:film.video.frames} : film;
      measure(); needsPaint = true; update();
      playhead = new FramePlayhead(config.frames, previousPosition ?? (layered ? target : initialTarget)*(config.frames-1));
      if (!video) available(playhead.position);
      schedule();
    } catch {/* The local poster remains if the film cannot load. */}
  }
  const visibility = new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    clearTimeout(releaseTimer);
    if (active) {
      last = 0;
      motionPosition = undefined;
      if (!config) configure(); else {update(); schedule();}
    } else {
      if (raf) cancelAnimationFrame(raf); raf = 0;
      releaseTimer = setTimeout(release, 1500);
    }
  }, {rootMargin:layered?'1700px 0px':'250px 0px'});
  const gate = document.querySelector('.invite-gate');
  if (layered && gate && !gate.hidden) {
    // Keep the compressed film until the chapter needs it. The worker and
    // decoded frames can wait until the entrance has finished playing.
    if (!preference.matches) {
      gate.garlandReady = manifestAt(stage.dataset.manifest).then(manifest => {
        const film = phone.matches ? manifest.mobile : manifest.desktop;
        if (!film.video || preference.matches) return;
        const src = film.video.src;
        const download = downloadFilm(src, 'low');
        preparedFilm = {src, download};
        return download.then(() => undefined);
      }).catch(() => { preparedFilm = undefined; });
    }
    gate.addEventListener('invite-opened', () => visibility.observe(stage), {once:true});
  } else visibility.observe(stage);
  addEventListener('scroll', update, {passive:true});
  addEventListener('resize', () => {
    if (phone.matches && lastWidth === innerWidth) return;
    chapterHeight = innerHeight;
    lastWidth = innerWidth; measure(); update(); schedule();
  }, {passive:true});
  phone.addEventListener('change', () => {if (active) configure(true); else {release(); playhead = undefined;}});
  document.addEventListener('visibilitychange', () => {if (!document.hidden) {last = 0; motionPosition = undefined; update(); schedule();}});
  preference.addEventListener('change', () => {
    if (preference.matches) {release(); stage.classList.remove('world-painted');}
    else if (active) configure();
  });
});
