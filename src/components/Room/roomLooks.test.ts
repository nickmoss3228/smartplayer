import { describe, expect, it } from 'vitest';
import { ROOM_LOOKS as SERVER_LOOKS } from '../../../backend/src/config/unlocks';
import { ROOM_LOOK_IDS } from '../../modules/experience/unlocks';
import { ROOM_LOOKS, roomLook } from './roomLooks';
import en from '../../locales/en/translation.json';
import ru from '../../locales/ru/translation.json';

describe('room looks', () => {
  it('are the ones the server knows', () => {
    expect(ROOM_LOOKS.map((l) => l.id)).toEqual([...SERVER_LOOKS]);
    expect(ROOM_LOOK_IDS).toEqual(SERVER_LOOKS.slice(1));
  });

  it('have a name in both languages', () => {
    for (const { id } of ROOM_LOOKS) {
      expect(en.house.looks).toHaveProperty(id);
      expect(ru.house.looks).toHaveProperty(id);
    }
  });

  it('fall back to the first one', () => {
    expect(roomLook('nope').id).toBe('classic');
    expect(roomLook(null).id).toBe('classic');
  });
});
