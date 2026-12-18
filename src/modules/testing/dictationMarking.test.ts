import { describe, it, expect } from 'vitest';

import { normalizeSpelling } from '../vocab/dictation';
import { normalizeTyped } from '../../../backend/src/helpers/testAttempts.js';

// A test's dictation is marked on the server, the app's own dictation in the
// browser. Both must read what was typed the same way, or a student taught by
// the app that "Don’t," equals "don't" would lose points in the test.
describe('dictation: test marking reads answers like the app', () => {
  const samples = [
    "I don’t know.",
    '  Hello,   WORLD!  ',
    'U.S. citizens',
    "it's   Tom's ‘bag’",
    'Where are you going?',
    'well, well, well...',
    'café au lait',
    '',
  ];

  it.each(samples)('%j', (raw) => {
    expect(normalizeTyped(raw)).toBe(normalizeSpelling(raw));
  });

  it('also sets aside the punctuation a whole sentence brings', () => {
    expect(normalizeTyped('Wait: he said "no" — twice; then left.')).toBe('wait he said no twice then left');
  });
});
