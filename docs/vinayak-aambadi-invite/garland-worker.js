// Read the invitation's single-track, constant-rate AVC movie. Reject other
// layouts so the browser's media element can handle them instead.
function readFilm(buffer, film) {
  const view = new DataView(buffer);
  const uint = offset => view.getUint32(offset);
  function box(start, end, name) {
    for (let p = start; p + 8 <= end;) {
      const size = uint(p);
      if (size < 8 || p + size > end) break;
      if (String.fromCharCode(...new Uint8Array(buffer, p + 4, 4)) === name) {
        return [p + 8, p + size];
      }
      p += size;
    }
    throw Error('Missing ' + name);
  }
  let range = [0, buffer.byteLength];
  for (const name of ['moov', 'trak', 'mdia', 'minf', 'stbl']) range = box(...range, name);
  const [table, end] = range;
  const [entries, entryEnd] = box(table, end, 'stsd');
  const [avc, avcEnd] = box(entries + 8, entryEnd, 'avc1');
  const [header, headerEnd] = box(avc + 78, avcEnd, 'avcC');
  const description = new Uint8Array(buffer, header, headerEnd - header);
  const codec = 'avc1.' + [...description.slice(1, 4)].map(n => n.toString(16).padStart(2, '0')).join('');
  const [sizes] = box(table, end, 'stsz');
  const [offsets] = box(table, end, 'stco');
  const [layout] = box(table, end, 'stsc');
  const [keys] = box(table, end, 'stss');
  const [timing] = box(table, end, 'stts');
  if (uint(sizes + 4) || uint(sizes + 8) !== film.frames || uint(timing + 4) !== 1 ||
      uint(keys + 4) !== Math.ceil(film.frames / 4)) throw Error('Unexpected timeline');
  const samples = [];
  let run = 0;
  for (let chunk = 1; chunk <= uint(offsets + 4); chunk++) {
    if (run + 1 < uint(layout + 4) && uint(layout + 20 + run * 12) === chunk) run++;
    let offset = uint(offsets + 4 + chunk * 4);
    const count = uint(layout + 12 + run * 12);
    for (let j = 0; j < count; j++) {
      const index = samples.length;
      if (index >= film.frames || (index % 4 === 0 && uint(keys + 8 + index) !== index + 1)) {
        throw Error('Unexpected sync sample');
      }
      const size = uint(sizes + 12 + index * 4);
      samples.push(new Uint8Array(buffer, offset, size));
      offset += size;
    }
  }
  if (samples.length !== film.frames) throw Error('Incomplete movie');
  return {samples, config:{codec, description, optimizeForLatency:true}};
}

let decoder, samples, fps, remaining = 0;
let requested = [];
let activeKeyOnly = false;
let batch = [];
let activeStart = -1;
let keyOnly = false;
function decodeNext() {
  if (!decoder || remaining || !requested.length) return;
  const start = requested.shift();
  activeStart = start;
  activeKeyOnly = keyOnly;
  remaining = activeKeyOnly ? 1 : Math.min(4, samples.length - start);
  for (let i = start; i < start + remaining; i++) {
    decoder.decode(new EncodedVideoChunk({
      type:i === start ? 'key' : 'delta',
      timestamp:Math.round(i * 1000000 / fps),
      data:samples[i]
    }));
  }
}

function fail() {
  postMessage({failed:true});
  self.close();
}

self.onmessage = async ({data}) => {
  try {
    if (data.blob) {
      const movie = readFilm(await data.blob.arrayBuffer(), data.film);
      if (!(await VideoDecoder.isConfigSupported(movie.config)).supported) return fail();
      samples = movie.samples;
      fps = data.film.fps;
      decoder = new VideoDecoder({
        output(frame) {
          remaining--;
          if (data.batchFrames) {
            batch.push(frame);
            if (remaining) return;
            postMessage({start:activeStart, frames:batch}, batch);
            batch = [];
          } else {
            const index = Math.round(frame.timestamp * fps / 1000000);
            postMessage({start:activeStart, index, frames:[frame]}, [frame]);
            if (remaining) return;
          }
          activeStart = -1;
          decodeNext();
        },
        error:fail
      });
      decoder.configure(movie.config);
      postMessage({ready:true});
      // A frame request can arrive during the asynchronous codec check.
      decodeNext();
    } else {
      // The queue can change several times while a group is in flight.
      const needsFullGroup = activeKeyOnly && !data.keyOnly;
      keyOnly = data.keyOnly;
      requested = data.groups.filter(start => start !== activeStart || needsFullGroup);
      decodeNext();
    }
  } catch { fail(); }
};
