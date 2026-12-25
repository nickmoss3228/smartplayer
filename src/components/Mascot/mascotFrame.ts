// components/Mascot/mascotFrame.ts
//
// The room round the live penguin. His box on the page is 7:9 and he fills most
// of it, so a big jump, eyes bouncing over his head or a flipper thrown wide went
// past the edge and was cut off in a straight line. The canvas is therefore larger
// than the box on every side, and the camera sees that much more: he stands where
// he stood and is as big as he was, with space to move.
//
// The shares are of the box's width (sides) and height (top, bottom). The two
// totals must be equal, so that the canvas keeps the box's 7:9. Measured over all 33
// moves (2026-12-25): the furthest he goes is 15% over the top, jumping in a top hat.

export const ROOM = { top: 0.24, bottom: 0, side: 0.12 } as const;

const TOTAL = 1 + 2 * ROOM.side;

/** The canvas's wrapper, over the box. */
export const roomInset = {
  top: `${-ROOM.top * 100}%`,
  bottom: `${-ROOM.bottom * 100}%`,
  left: `${-ROOM.side * 100}%`,
  right: `${-ROOM.side * 100}%`,
};

/** For camera.setViewOffset: the box is 1 by 1, the canvas reaches past it. */
export const viewOffset = [1, 1, -ROOM.side, -ROOM.top, TOTAL, TOTAL] as const;
