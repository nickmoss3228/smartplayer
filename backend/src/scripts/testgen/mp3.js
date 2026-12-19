// Minimal MP3 (MPEG-1/2/2.5 Layer III) frame parser and joiner, no dependencies.
// The test generator voices a script line by line, then joins the clips with short
// silences and needs each clip's exact duration, so everything is counted in frames.

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES = {
  3: [44100, 48000, 32000], // MPEG-1
  2: [22050, 24000, 16000], // MPEG-2
  0: [11025, 12000, 8000], // MPEG-2.5
};

// Returns the frame description for the 4 bytes at `pos`, null when it is not a valid
// header, or { badLayer: true } for a valid sync that is not Layer III.
function parseHeader(buf, pos) {
  if (pos + 4 > buf.length) return null;
  const b1 = buf[pos + 1];
  if (buf[pos] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 3;
  if (version === 1) return null; // reserved
  const layer = (b1 >> 1) & 3;
  if (layer === 0) return null; // reserved
  const b2 = buf[pos + 2];
  const bitrateIndex = b2 >> 4;
  const rateIndex = (b2 >> 2) & 3;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  if (layer !== 1) return { badLayer: true };
  const mpeg1 = version === 3;
  const bitrate = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex] * 1000;
  const sampleRate = SAMPLE_RATES[version][rateIndex];
  const padding = (b2 >> 1) & 1;
  const samples = mpeg1 ? 1152 : 576;
  const length = Math.floor(((mpeg1 ? 144 : 72) * bitrate) / sampleRate) + padding;
  const mono = buf[pos + 3] >> 6 === 3;
  return { length, samples, sampleRate, mpeg1, mono };
}

function audioEnd(buf) {
  const end = buf.length;
  if (end >= 128 && buf.toString("latin1", end - 128, end - 125) === "TAG") return end - 128;
  return end;
}

function audioStart(buf) {
  if (buf.length >= 10 && buf.toString("latin1", 0, 3) === "ID3") {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    const footer = buf[5] & 0x10 ? 10 : 0;
    return 10 + size + footer;
  }
  return 0;
}

function isXingFrame(buf, offset, header) {
  const tagAt = header.mpeg1 ? (header.mono ? 21 : 36) : header.mono ? 13 : 21;
  const tag = buf.toString("latin1", offset + tagAt, offset + tagAt + 4);
  if (tag === "Xing" || tag === "Info") return true;
  return buf.toString("latin1", offset + 36, offset + 40) === "VBRI";
}

export function readFrames(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const end = audioEnd(buf);
  const frames = [];
  let sawBadLayer = false;
  let pos = audioStart(buf);
  let syncedAt = -1;

  while (pos + 4 <= end) {
    const h = parseHeader(buf, pos);
    if (h?.badLayer) sawBadLayer = true;
    let ok = false;
    if (h && !h.badLayer && pos + h.length <= end) {
      const next = pos + h.length;
      // Already in sync (right after an accepted frame): trust it even when garbage follows.
      if (next === end || pos === syncedAt) ok = true;
      else {
        const n = parseHeader(buf, next);
        ok = Boolean(n && !n.badLayer);
      }
    }
    if (ok) {
      frames.push({ offset: pos, length: h.length, samples: h.samples, sampleRate: h.sampleRate, _h: h });
      pos += h.length;
      syncedAt = pos;
    } else {
      pos += 1;
    }
  }

  if (!frames.length) {
    throw new Error(sawBadLayer ? "Not a Layer III MP3" : "No MP3 frames found");
  }
  // A Xing/Info/VBRI header is only ever the first frame.
  if (isXingFrame(buf, frames[0].offset, frames[0]._h)) frames.shift();
  if (!frames.length) throw new Error("No MP3 frames found");
  return {
    frames: frames.map(({ offset, length, samples, sampleRate }) => ({ offset, length, samples, sampleRate })),
    sampleRate: frames[0].sampleRate,
  };
}

export function durationSeconds(buffer) {
  const { frames, sampleRate } = readFrames(buffer);
  return frames.reduce((sum, f) => sum + f.samples, 0) / sampleRate;
}

// Whole silent frames, at least `seconds` long, using a real frame's 4-byte header.
export function silence(templateHeader, seconds) {
  const header = Buffer.from(templateHeader).subarray(0, 4);
  header[1] |= 1; // no CRC
  header[2] &= ~0x02; // no padding
  const h = parseHeader(header, 0);
  if (!h || h.badLayer) throw new Error("Invalid template header");
  const count = Math.max(0, Math.ceil((seconds * h.sampleRate) / h.samples - 1e-9));
  const frame = Buffer.alloc(h.length);
  header.copy(frame);
  return Buffer.concat(Array.from({ length: count }, () => frame));
}

export function joinClips(buffers, gapSeconds) {
  const parts = [];
  const starts = [];
  const durations = [];
  let sampleRate = 0;
  let totalSamples = 0;
  let gapHeader = null;

  buffers.forEach((clip, i) => {
    const buf = Buffer.isBuffer(clip) ? clip : Buffer.from(clip);
    const read = readFrames(buf);
    if (!sampleRate) sampleRate = read.sampleRate;
    else if (read.sampleRate !== sampleRate) {
      throw new Error(`Clip ${i} has sample rate ${read.sampleRate}, expected ${sampleRate}`);
    }
    if (!gapHeader) gapHeader = Buffer.from(buf.subarray(read.frames[0].offset, read.frames[0].offset + 4));

    if (i > 0) {
      const gap = silence(gapHeader, gapSeconds);
      if (gap.length) {
        parts.push(gap);
        totalSamples += (gap.length / parseHeader(gap, 0).length) * parseHeader(gap, 0).samples;
      }
    }
    starts.push(totalSamples / sampleRate);
    let clipSamples = 0;
    for (const f of read.frames) {
      parts.push(buf.subarray(f.offset, f.offset + f.length));
      clipSamples += f.samples;
    }
    durations.push(clipSamples / sampleRate);
    totalSamples += clipSamples;
  });

  return {
    audio: Buffer.concat(parts),
    starts,
    durations,
    total: sampleRate ? totalSamples / sampleRate : 0,
  };
}
