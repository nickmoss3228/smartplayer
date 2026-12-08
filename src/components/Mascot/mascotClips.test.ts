import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  ACTIONS,
  BODY_BONES,
  EXPRESSIONS,
  FACE_BONES,
  LID_BONES,
  blinkAmount,
  closeAngle,
  closedLids,
  splitClips,
  trackNode,
} from './mascotClips';

const quatTrack = (bone: string, times: number[], values?: number[]) =>
  new THREE.QuaternionKeyframeTrack(
    `${bone}.quaternion`,
    times,
    values ?? times.flatMap(() => [0, 0, 0, 1]),
  );
const vecTrack = (name: string, times: number[]) =>
  new THREE.VectorKeyframeTrack(name, times, times.flatMap(() => [0, 0, 0]));

// The exporter bakes every bone into every clip.
const allBoneTracks = () => [
  ...[...FACE_BONES].map((b) => quatTrack(b, [0, 1])),
  ...[...BODY_BONES].map((b) => quatTrack(b, [0, 1])),
  vecTrack('hips.position', [0, 1]),
  vecTrack('mouth.scale', [0, 1]),
];

const blinkClip = () => {
  const times = [0, 2 / 30, 4 / 30, 7 / 30];
  const tracks: THREE.KeyframeTrack[] = LID_BONES.map((b, n) =>
    // 43% of 7/30 s is 0.100 s, nearest key is index 2 (4/30 s): x = n + 1 there, identity elsewhere
    quatTrack(b, times, [0, 0, 0, 1, 0, 0, 0, 1, n + 1, 0, 0, 1, 0, 0, 0, 1]),
  );
  tracks.push(quatTrack('eye_L', times), vecTrack('lidUp_L.position', times));
  return new THREE.AnimationClip('blink', 7 / 30, tracks);
};

const fullSet = (): THREE.AnimationClip[] => [
  ...EXPRESSIONS.map((e, i) => new THREE.AnimationClip(`face_${e}`, 1 + i, allBoneTracks())),
  ...ACTIONS.map((a, i) => new THREE.AnimationClip(a, 2 + i, allBoneTracks())),
  blinkClip(),
];

describe('splitClips', () => {
  it('returns every expression and every action', () => {
    const r = splitClips(fullSet());
    expect(Object.keys(r.face).sort()).toEqual([...EXPRESSIONS].sort());
    expect(Object.keys(r.body).sort()).toEqual([...ACTIONS].sort());
  });

  it('keeps only face-bone tracks in face clips and only body-bone tracks in body clips', () => {
    const r = splitClips(fullSet());
    for (const e of EXPRESSIONS) {
      const tracks = r.face[e].tracks;
      expect(tracks.length).toBeGreaterThan(0);
      for (const t of tracks) expect(FACE_BONES.has(trackNode(t))).toBe(true);
      expect(tracks.some((t) => t.name === 'mouth.scale')).toBe(true);
      expect(tracks.some((t) => t.name === 'hips.position')).toBe(false);
    }
    for (const a of ACTIONS) {
      const tracks = r.body[a].tracks;
      expect(tracks.length).toBeGreaterThan(0);
      for (const t of tracks) expect(BODY_BONES.has(trackNode(t))).toBe(true);
      expect(tracks.some((t) => t.name === 'hips.position')).toBe(true);
      expect(tracks.some((t) => t.name === 'mouth.scale')).toBe(false);
    }
  });

  it('renames face clips to the bare expression and leaves body clip names', () => {
    const r = splitClips(fullSet());
    expect(r.face.happy.name).toBe('happy');
    for (const e of EXPRESSIONS) expect(r.face[e].name).toBe(e);
    for (const a of ACTIONS) expect(r.body[a].name).toBe(a);
  });

  it('preserves durations', () => {
    const r = splitClips(fullSet());
    EXPRESSIONS.forEach((e, i) => expect(r.face[e].duration).toBe(1 + i));
    ACTIONS.forEach((a, i) => expect(r.body[a].duration).toBe(2 + i));
  });

  it('takes closedLids from the blink clip', () => {
    expect(splitClips(fullSet()).closedLids.size).toBe(LID_BONES.length);
  });

  it('falls back to face_neutral, with a warning, when a face clip is missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const clips = fullSet().filter((c) => c.name !== 'face_crazy');
    const r = splitClips(clips);
    expect(r.face.crazy.name).toBe('crazy');
    expect(r.face.crazy.duration).toBe(clips.find((c) => c.name === 'face_neutral')!.duration);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/face_crazy/));
    warn.mockRestore();
  });

  it('falls back to idle, with a warning, when a body clip is missing (a GLB behind the code)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const clips = fullSet().filter((c) => c.name !== 'dance');
    const r = splitClips(clips);
    expect(r.body.dance.name).toBe('dance');
    expect(r.body.dance.duration).toBe(clips.find((c) => c.name === 'idle')!.duration);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/"dance"/));
    warn.mockRestore();
  });

  it('throws naming the missing blink clip', () => {
    const clips = fullSet().filter((c) => c.name !== 'blink');
    expect(() => splitClips(clips)).toThrow(/"blink"/);
  });
});

describe('closedLids', () => {
  it('returns one quaternion per lid bone, taken from the nearest key to 43% of the duration', () => {
    const r = closedLids(blinkClip());
    expect([...r.keys()].sort()).toEqual([...LID_BONES].sort());
    LID_BONES.forEach((b, n) => expect(r.get(b)!.x).toBe(n + 1));
  });

  it('picks the key nearest 43% of the blink duration', () => {
    const times = [0, 2 / 30, 4 / 30, 7 / 30];
    // mark each key with a distinct x so the choice is visible
    const values = [0, 0, 0, 1, 1, 0, 0, 1, 2, 0, 0, 1, 3, 0, 0, 1];
    const clip = new THREE.AnimationClip('blink', 7 / 30, [quatTrack('lidUp_L', times, values)]);
    const mid = (7 / 30) * 0.43;
    const nearest = times.reduce((best, t, i) => (Math.abs(t - mid) < Math.abs(times[best] - mid) ? i : best), 0);
    expect(closedLids(clip).get('lidUp_L')!.x).toBe(values[nearest * 4]);
    expect(nearest).toBe(2);
  });

  it('picks an early key when the clip is short', () => {
    const clip = new THREE.AnimationClip('blink', 1, [
      quatTrack('lidUp_R', [0, 0.4, 1], [0, 0, 0, 1, 5, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    expect(closedLids(clip).get('lidUp_R')!.x).toBe(5);
  });

  it('ignores non-lid tracks and non-quaternion tracks', () => {
    const r = closedLids(blinkClip());
    expect(r.has('eye_L')).toBe(false);
    // the lidUp_L.position vector track must not overwrite the quaternion
    expect(r.get('lidUp_L')).toBeInstanceOf(THREE.Quaternion);
    expect(r.size).toBe(LID_BONES.length);

    const onlyVector = new THREE.AnimationClip('blink', 1, [vecTrack('lidUp_L.position', [0, 1])]);
    expect(closedLids(onlyVector).size).toBe(0);
  });
});

describe('closeAngle', () => {
  const rx = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (deg * Math.PI) / 180);
  const deg = (rad: number) => Math.round((rad * 180) / Math.PI);

  it('rolls an upper lid forwards through the half turn to shut, never back through the head', () => {
    // the real rig: open at 53.5 deg, shut half a turn on
    expect(deg(closeAngle('lidUp_L', rx(53.5), rx(233.5)))).toBe(180);
    expect(deg(closeAngle('lidUp_R', rx(41.5), rx(233.5)))).toBe(192); // excited: wider open
  });

  it('rolls a lid that is not an upper lid the other way', () => {
    expect(deg(closeAngle('lidLow_L', rx(115), rx(111)))).toBe(-4);
    expect(deg(closeAngle('lidLow_R', rx(123), rx(111)))).toBe(-12);
  });

  it('allows a small step back when the face already has the lid past the blink pose', () => {
    expect(deg(closeAngle('lidUp_L', rx(240), rx(233.5)))).toBe(-7);
    expect(deg(closeAngle('lidLow_L', rx(105), rx(111)))).toBe(6);
  });
});

describe('blinkAmount', () => {
  it('is 0 outside the blink', () => {
    expect(blinkAmount(-1)).toBe(0);
    expect(blinkAmount(0)).toBe(0);
    expect(blinkAmount(0.16)).toBe(0);
    expect(blinkAmount(1)).toBe(0);
  });

  it('is a triangle peaking at 1 in the middle', () => {
    expect(blinkAmount(0.08)).toBeCloseTo(1);
    expect(blinkAmount(0.04)).toBeCloseTo(0.5);
    expect(blinkAmount(0.12)).toBeCloseTo(0.5);
  });
});

describe('trackNode', () => {
  it('strips the property from the track name', () => {
    expect(trackNode(quatTrack('lidUp_L', [0]))).toBe('lidUp_L');
    expect(trackNode(vecTrack('hips.position', [0]))).toBe('hips');
  });
});
