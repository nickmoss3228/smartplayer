"""The 2D room's paintings (December 2026): the cabin at night and in the
morning, from reference/cabin_night_2000.webp and cabin_morning_2000.webp
(2000 x 1125 each, the user's pictures; the same room, so one set of points).

Writes, for src/components/Room2D/roomProto.ts:
  - src/assets/room/room_cabin.webp and room_cabin_morning.webp: the paintings at
    1280 x 720, the size every point in roomProto.ts (PROTO.fx) is measured in;
  - src/assets/room/window_mask.png: the window's glass, white, over the box
    PROTO.fx.window; the snow is drawn only where it is opaque, so never over
    the frame or the mullions.

Run from the repo root: python assets-src/room/import_cabin.py
"""
from PIL import Image, ImageFilter
import numpy as np

SRC = "assets-src/room/reference/cabin_night_2000.webp"
OUT = "src/assets/room/room_cabin.webp"
SRC_MORNING = "assets-src/room/reference/cabin_morning_2000.webp"   # the same room by day
OUT_MORNING = "src/assets/room/room_cabin_morning.webp"
MASK = "src/assets/room/window_mask.png"
WINDOW = (732, 142, 1036, 438)   # PROTO.fx.window, in pixels of the 1280 x 720 painting

im = Image.open(SRC).convert("RGB").resize((1280, 720), Image.LANCZOS)
im.save(OUT, "WEBP", quality=86, method=6)
Image.open(SRC_MORNING).convert("RGB").resize((1280, 720), Image.LANCZOS).save(OUT_MORNING, "WEBP", quality=86, method=6)

# the glass: the night sky is blue, the frame is brown wood
box = np.asarray(im.crop(WINDOW)).astype(int)
r, g, b = box[..., 0], box[..., 1], box[..., 2]
sky = (b > r + 12) & (b > 35)
# the town's lit windows are orange: fill every hole in the glass that the wood does not reach
wood = Image.fromarray((~sky).astype(np.uint8) * 255, "L").copy()   # a copy: fromarray shares a read-only buffer
from PIL import ImageDraw
for x, y in [(0, 0), (wood.width - 1, 0), (0, wood.height - 1), (wood.width - 1, wood.height - 1)]:
    ImageDraw.floodfill(wood, (x, y), 128)
glass = Image.fromarray(((np.asarray(wood) != 128)).astype(np.uint8) * 255, "L")
glass = glass.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
glass = glass.filter(ImageFilter.MinFilter(3))                                     # and keep a pixel off the wood
glass = glass.filter(ImageFilter.GaussianBlur(0.6))
white = Image.new("RGBA", glass.size, (255, 255, 255, 0))
white.putalpha(glass)
white.save(MASK)
print("wrote", OUT, MASK, glass.size)
