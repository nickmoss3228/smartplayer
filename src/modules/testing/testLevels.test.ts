import { describe, it, expect } from 'vitest';

import { TEST_LEVELS } from './testLevels';
import { TEST_ITEM_GENRES } from '../../services/testBankServices';
import {
  TEST_LEVELS as SERVER_LEVELS,
  TEST_ITEM_GENRES as SERVER_GENRES,
} from '../../../backend/src/config/testLevels.js';

// The page that explains the tests and the server that will run them must
// state the same rules: what the page promises is what a test enforces.
describe('test levels: page and server agree', () => {
  it('has the same levels with the same rules', () => {
    const page = TEST_LEVELS.map(({ id, audios, plays, totalMinutes, passPercent, tasks }) => ({
      id,
      audios,
      plays,
      totalMinutes,
      passPercent,
      tasks,
    }));
    expect(page).toEqual(SERVER_LEVELS);
  });

  it('has the same genres', () => {
    expect(TEST_ITEM_GENRES).toEqual(SERVER_GENRES);
  });
});
