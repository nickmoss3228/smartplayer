# Room textures

PBR texture sets for the 3D rooms. Which surface wears which set is decided in one file:
`src/components/Room/surfaces.config.ts`. To swap a texture, replace the files in a set's
folder (same names) or point a surface at another folder.

Each folder may hold `color.jpg` (sRGB), `normal.jpg` (OpenGL / +Y), `roughness.jpg`,
`ao.jpg`, `metalness.jpg`, all 1K and tileable.

Source: ambientCG (https://ambientcg.com), 1K JPG downloads, licence CC0 1.0 (public domain:
free to use and to modify, also commercially; credit is not required). The zips from
D:/Textures carried no licence file; CC0 is ambientCG's published licence for every asset.

Copied from the zips: Color -> color.jpg, NormalGL -> normal.jpg, Roughness -> roughness.jpg,
AmbientOcclusion -> ao.jpg, Metalness -> metalness.jpg (ornaments only). Not copied:
Displacement, NormalDX, the .blend/.usdc/.mtlx/.tres files, previews.

| folder | ambientCG asset | note |
|---|---|---|
| planks019 | Planks019 | unmodified |
| woodfloor064 | WoodFloor064 | converted from PNG to JPG (quality 88, with Blender) |
| wood066 | Wood066 | unmodified |
| bricks102 | Bricks102 | unmodified (2:1 picture) |
| carpet012 | Carpet012 | unmodified |
| clay004 | Clay004 | unmodified |
| tiles074 | Tiles074 | unmodified |
| fabric026 | Fabric026 | resized to 512 px (small cushions) |
| plastic008, plastic013a | Plastic008, Plastic013A | resized to 512 px |
| ornament006, ornament007 | ChristmasTreeOrnament006 / 007 | resized to 512 px (baubles are a few cm) |
| surfaceimperfections015 | SurfaceImperfections015 | roughness only; laid over a set's roughness at runtime (`scuff`) |

Resizing was done with Blender (`image.scale`, JPG quality 88, data maps kept linear).
Which maps are actually loaded is listed in `TEXTURE_SETS` (each 1K map is ~5 MB of video
memory), so a folder may hold files the room does not use.

Tinting, tiling scale and the scuff overlay are applied in code (`surfaces.config.ts`),
not baked into the files.
