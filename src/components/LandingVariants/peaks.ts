/**
 * The loudness of «Жизнь Лео» (Leo's part 1), measured once from the recording,
 * so the landing draws the real waveform without downloading and decoding the
 * file. 280 bars over the whole part, and 72 over the one phrase the demos keep
 * coming back to (phrase 10). Heights are 0-99.
 */
export const PART_SECONDS = 69.56;

// prettier-ignore
export const PART_PEAKS = [37,50,34,80,42,1,22,57,58,29,1,40,27,41,34,28,17,4,2,49,42,41,53,47,1,8,31,15,36,60,43,52,28,32,17,13,4,2,50,58,27,53,28,36,1,27,33,6,1,9,44,20,47,44,36,27,18,3,1,11,20,37,49,28,32,7,1,1,33,47,54,16,1,1,66,46,55,26,22,1,1,1,1,1,26,32,17,26,10,1,1,27,64,42,35,8,4,31,40,10,27,28,57,34,29,8,29,56,42,31,52,58,39,40,35,4,2,20,62,58,66,52,41,40,30,21,36,47,22,28,36,11,2,1,1,37,61,57,35,41,19,1,44,36,36,31,40,31,29,12,1,3,56,62,45,12,6,22,64,20,76,56,10,22,22,76,27,14,38,44,29,25,1,1,52,75,37,47,43,33,27,27,33,30,28,12,8,2,1,2,38,44,43,2,8,32,99,59,39,46,29,15,10,1,11,68,34,19,1,60,51,49,23,10,1,12,36,67,35,52,31,14,4,1,1,35,62,62,42,19,11,1,23,55,99,32,12,21,30,50,42,36,12,1,4,66,21,2,5,44,50,57,31,57,29,41,24,33,26,19,12,4,42,37,58,15,27,33,52,27,19,3,1,17,47,20,14,20,18,3];

// prettier-ignore
export const PHRASE_PEAKS = [36,9,24,99,48,11,40,44,76,43,23,44,19,40,97,88,15,26,23,11,38,39,30,38,27,12,15,53,49,35,20,11,14,12,5,1,34,37,43,14,5,35,42,23,47,46,37,22,5,4,17,22,27,19,30,20,49,38,1,5,4,16,7,8,6];

/** Where each phrase starts, for drawing before the story arrives from the server (which then has the last word). */
export const PART_MARKERS = [0.1, 2.5, 4.5, 6.4, 9.4, 12.3, 16.95, 20.8, 23.8, 29, 33, 37.6, 43.4, 47, 53.4, 60.5];

/** «Because the local shop is near my house, it is convenient for me to work here.» */
export const DEMO_PHRASE = 9;
/** «I am 22 years old.» The answer to the quiz question the demos ask. */
export const AGE_PHRASE = 2;
