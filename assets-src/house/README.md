# The penguin house from ArchiCAD

`public/models/penguin-house.glb` is made from the ArchiCAD export `D:/Textures/PenguinHouse.ifc`
(File > Save As > IFC 2x3) by `ifc-to-glb.mjs`:

- web-ifc tessellates every element; its output is already in metres, Y up.
- One glTF node per element, named by role: `floor`, `wall_1..4`, `roof`, `window_big`,
  `window_2`, `door_1`, `armchair`, `sofa`, `fridge`, `fireplace`. Under each, `<role>_partN`.
- Materials are named after the ArchiCAD surface styles (`oak`, `pine`, `paint_burgundy`,
  `glass`...), so `src/components/Room/surfaces.config.ts` (HOUSE_MATERIALS) can put the
  room's textures on them. The IFC has no UVs; the app projects them (box mapping).

To redo it after a new export (the tools are kept outside the app's dependencies):

    mkdir D:\Textures\ifc-tools; cd D:\Textures\ifc-tools
    npm init -y; npm pkg set type=module
    npm install web-ifc@0.0.66 @gltf-transform/core@4
    node <repo>\assets-src\house\ifc-to-glb.mjs D:\Textures\PenguinHouse.ifc <repo>\public\models\penguin-house.glb

The style table in the script is keyed by this file's colours; a new ArchiCAD material gets a
generic name (`ifc_N`) until it is added there.
