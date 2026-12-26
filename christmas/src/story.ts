// What is said, heard and when, in each ending. Seconds from the start.
import type { Line, Who } from "./words";
import type { Sound } from "./voice";

export interface Cue {
  at: number;
  line?: Line;
  sound?: Sound;
}

export const STORY: Record<Who, { end: number; cues: Cue[] }> = {
  santa: {
    end: 16.5,
    cues: [
      { at: 0.3, line: { en: "Santa is ready!", ru: "Санта готов!" } },
      { at: 2.9, line: { en: "He gets into the sleigh.", ru: "Он садится в сани." } },
      { at: 3.9, sound: "pop" },
      { at: 5.6, line: { en: "Goodbye, Santa!", ru: "До свидания, Санта!" } },
      { at: 7.6, sound: "bells" },
      { at: 8.2, line: { en: "The sleigh flies away!", ru: "Сани улетают!" } },
      { at: 10.5, sound: "bells" },
      { at: 13, line: { en: "Merry Christmas!", ru: "С Рождеством!" } },
      { at: 13.2, sound: "bells" },
    ],
  },
  snowman: {
    end: 18.5,
    cues: [
      { at: 0.3, line: { en: "The snowman goes outside.", ru: "Снеговик выходит на улицу." } },
      { at: 3.8, line: { en: "He stands in the snow.", ru: "Он стоит на снегу." } },
      { at: 6.6, sound: "tweet" },
      { at: 7.2, line: { en: "A bird sits on his head.", ru: "Птичка садится ему на голову." } },
      { at: 9.6, sound: "tweet" },
      { at: 11, line: { en: "The bird eats the carrot!", ru: "Птичка ест морковку!" } },
      { at: 11.8, sound: "munch" },
      { at: 12.7, sound: "munch" },
      { at: 13.6, sound: "munch" },
      { at: 15.4, line: { en: "Oh no! Where is my nose?", ru: "Ой! Где мой нос?" } },
      { at: 17, sound: "tweet" },
    ],
  },
  elf: {
    end: 17.5,
    cues: [
      { at: 0.3, line: { en: "The elf goes back to work.", ru: "Эльф возвращается к работе." } },
      { at: 3.4, line: { en: "She makes a toy.", ru: "Она мастерит игрушку." } },
      ...[4, 4.7, 5.4, 6.1, 6.8].map((at) => ({ at, sound: "knock" as const })),
      { at: 7.6, line: { en: "She packs the present.", ru: "Она упаковывает подарок." } },
      { at: 8.9, sound: "pop" },
      { at: 9.6, sound: "pop" },
      { at: 10.2, sound: "win" },
      { at: 11.4, line: { en: "The presents are for Santa!", ru: "Подарки для Санты!" } },
      { at: 12.9, sound: "pop" },
      { at: 14.4, sound: "pop" },
      { at: 15.4, line: { en: "Great work, elf!", ru: "Отличная работа, эльф!" } },
    ],
  },
};
