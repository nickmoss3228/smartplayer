import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { durationSeconds, joinClips, readFrames, silence } from "./mp3.js";

const FRAME = 1152 / 44100;

// MPEG-1 Layer III, 128 kbps, 44.1 kHz, joint stereo, no CRC: FF FB 90 44.
const frame = ({ padding = 0, sampleRateIndex = 0, mono = false } = {}) => {
  const b2 = (9 << 4) | (sampleRateIndex << 2) | (padding << 1);
  const rate = [44100, 48000, 32000][sampleRateIndex];
  const length = Math.floor((144 * 128000) / rate) + padding;
  const buf = Buffer.alloc(length);
  buf.set([0xff, 0xfb, b2, mono ? 0xc4 : 0x44]);
  return buf;
};
const frames = (n, opts) => Buffer.concat(Array.from({ length: n }, () => frame(opts)));

const infoFrame = (tag = "Info", mono = false) => {
  const buf = frame({ mono });
  buf.write(tag, mono ? 4 + 17 : 4 + 32, "latin1");
  return buf;
};

const id3v2 = (bodyLength) => {
  const head = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, bodyLength >> 7, bodyLength & 0x7f]);
  return Buffer.concat([head, Buffer.alloc(bodyLength, 0x41)]);
};

describe("readFrames", () => {
  it("skips a leading ID3v2 tag and a trailing ID3v1 tag", () => {
    const tail = Buffer.alloc(128);
    tail.write("TAG", 0, "latin1");
    const { frames: found, sampleRate } = readFrames(Buffer.concat([id3v2(300), frames(5), tail]));
    assert.equal(found.length, 5);
    assert.equal(sampleRate, 44100);
    assert.equal(found[0].offset, 10 + 300);
    assert.equal(found[0].length, 417);
    assert.equal(found[0].samples, 1152);
  });

  it("honours the ID3v2 footer flag", () => {
    const tag = id3v2(20);
    tag[5] = 0x10;
    const { frames: found } = readFrames(Buffer.concat([tag, Buffer.alloc(10), frames(3)]));
    assert.equal(found.length, 3);
    assert.equal(found[0].offset, 40);
  });

  it("drops Info, Xing and VBRI header frames", () => {
    for (const tag of ["Info", "Xing"]) {
      assert.equal(readFrames(Buffer.concat([infoFrame(tag), frames(4)])).frames.length, 4);
    }
    assert.equal(readFrames(Buffer.concat([infoFrame("Info", true), frames(2)])).frames.length, 2);
    const vbri = frame();
    vbri.write("VBRI", 36, "latin1");
    assert.equal(readFrames(Buffer.concat([vbri, frames(3)])).frames.length, 3);
  });

  it("counts padded frames with their longer length", () => {
    const buf = Buffer.concat([frame(), frame({ padding: 1 }), frame()]);
    assert.deepEqual(readFrames(buf).frames.map((f) => f.length), [417, 418, 417]);
  });

  it("survives garbage bytes between frames", () => {
    const buf = Buffer.concat([frames(3), Buffer.from([1, 2, 3, 0xff, 0x00, 7]), frames(3)]);
    assert.equal(readFrames(buf).frames.length, 6);
  });

  it("throws on empty or non-mp3 data", () => {
    assert.throws(() => readFrames(Buffer.alloc(0)));
    assert.throws(() => readFrames(Buffer.from("this is definitely not an mp3 file")));
  });

  it("throws on a Layer II stream", () => {
    const buf = Buffer.alloc(417 * 3);
    for (let i = 0; i < 3; i++) buf.set([0xff, 0xfd, 0x90, 0x44], i * 417);
    assert.throws(() => readFrames(buf), /Layer III/);
  });
});

describe("durationSeconds", () => {
  it("is N * 1152 / 44100", () => {
    assert.equal(durationSeconds(frames(10)), (10 * 1152) / 44100);
  });

  it("ignores the Info frame", () => {
    assert.equal(durationSeconds(Buffer.concat([infoFrame(), frames(10)])), (10 * 1152) / 44100);
  });
});

describe("silence", () => {
  it("rounds up to whole frames and decodes as valid frames", () => {
    const s = silence(frame({ padding: 1 }), 0.5);
    const count = Math.ceil(0.5 / FRAME);
    assert.equal(s.length, count * 417);
    const { frames: found } = readFrames(s);
    assert.equal(found.length, count);
    assert.ok(found.length * FRAME >= 0.5);
    assert.ok(s.subarray(4, 417).every((b) => b === 0));
  });

  it("clears padding and sets the no-CRC bit", () => {
    const s = silence(Buffer.from([0xff, 0xfa, 0x92, 0x44]), 0.1);
    assert.deepEqual([...s.subarray(0, 4)], [0xff, 0xfb, 0x90, 0x44]);
  });

  it("gives an exact number of frames for an exact duration", () => {
    assert.equal(silence(frame(), FRAME * 4).length, 4 * 417);
    assert.equal(silence(frame(), 0).length, 0);
  });
});

describe("joinClips", () => {
  it("computes starts, durations and total from frame counts", () => {
    const a = Buffer.concat([id3v2(40), infoFrame(), frames(10)]);
    const b = frames(20);
    const c = Buffer.concat([frames(5), Buffer.from([9, 9, 9])]);
    const gapFrames = Math.ceil(0.3 / FRAME);
    const gap = gapFrames * 1152;
    const out = joinClips([a, b, c], 0.3);

    assert.deepEqual(out.durations, [(10 * 1152) / 44100, (20 * 1152) / 44100, (5 * 1152) / 44100]);
    assert.equal(out.starts[0], 0);
    assert.equal(out.starts[1], (10 * 1152 + gap) / 44100);
    assert.equal(out.starts[2], (30 * 1152 + 2 * gap) / 44100);
    assert.equal(out.total, (35 * 1152 + 2 * gap) / 44100);

    const joined = readFrames(out.audio);
    assert.equal(joined.frames.length, 35 + 2 * gapFrames);
    assert.equal(durationSeconds(out.audio), out.total);
    assert.equal(out.audio.length, (35 + 2 * gapFrames) * 417);
  });

  it("puts no gap before the first or after the last clip", () => {
    const out = joinClips([frames(3)], 1);
    assert.equal(out.audio.length, 3 * 417);
    assert.equal(out.total, (3 * 1152) / 44100);
  });

  it("throws on mismatched sample rates", () => {
    assert.throws(() => joinClips([frames(3), frames(3, { sampleRateIndex: 1 })], 0.2), /sample rate/);
  });

  it("throws when a clip is not an mp3", () => {
    assert.throws(() => joinClips([frames(3), Buffer.alloc(0)], 0.2));
  });
});
