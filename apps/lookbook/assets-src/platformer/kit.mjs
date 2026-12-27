// The notes of the starter kit, which go into its zip: written for whoever opens it, an agent first.
export const KIT_README = `# Street fight kit

The art of the \`platformer\` demo of twopoint5d.dev: a fighter, a bot in four colours, a city in three
layers, a tile set and the bursts of a hit. CC0 1.0, use it for whatever you like. Image models painted it, code
drew it as pixel art: https://twopoint5d.dev/credits/#street-fight

Pixel art at a high resolution: draw one pixel of the art as one CSS pixel or smaller, filtered
\`nearest\`. The fighter is about 235 pixels tall. Every figure faces right.

| file | what | how twopoint5d reads it |
| --- | --- | --- |
| \`fighter.json\` + \`fighter.png\` | Aseprite sheet, trimmed, canvas 384 × 304 | store item \`{"atlasUrl": "fighter.json"}\` |
| \`bot.json\` + \`bot.png\` | Aseprite sheet, trimmed, canvas 384 × 304 | store item \`{"atlasUrl": "bot.json"}\` |
| \`bot-palette.png\` | 16 × 4: the bot in white, acid, cyan, magenta | \`PaletteSwap\` |
| \`tiles.png\` | tile set, 64 × 64, four a row, no margin, no spacing | \`{"imageUrl": "tiles.png", "tileSet": {"tileWidth": 64, "tileHeight": 64}}\` |
| \`bursts.json\` + \`bursts.png\` | TexturePacker atlas: \`burst-0\` … \`burst-3\`, \`dust-0\` … \`dust-2\` | \`{"atlasUrl": "bursts.json"}\` |
| \`sky.png\` 4096 × 1024, \`skyline.png\` 1366 × 640, \`streets.png\` 2772 × 1024 | backdrop, back to front, each repeats sideways without a seam | \`{"imageUrl": …}\` |

## Animations

The tags of the sheets. The slice \`pivot\` marks the pixel the feet stand on.

- fighter, loops: \`idle\`, \`run\`, \`jump\`, \`fall\`, \`win\`
- fighter, once: \`land\`, \`punch\`, \`kick\`, \`flying-kick\`, \`hit\`
- bot, loops: \`roll\`; once: \`attack\`, \`hit\`, \`die\`

No frame carries the height of a jump: she is drawn at the ground, moving her up is up to the game. A
strike lands while the longest frame of its animation is on screen.

## Tiles, by id

| | | | |
| --- | --- | --- | --- |
| 1 street, left end | 2 street | 3 street, tagged | 4 street, right end |
| 5 wall, left end | 6 wall | 7 wall with pipes | 8 wall, right end |
| 9 beam, left end | 10 beam | 11 beam, right end | 12 scaffold |
| 13 crate | 14 crate, tagged | 15 fence | 16 neon sign |

One stands on 1 to 4, on the crates and on a beam, which fills the upper half of its tile. Walls go
below the street. Scaffold, fence and sign are scenery.

## Placing the backdrop

With the street at y = 0 and y up, the bottom edges lie at 0 for the sky, 90 for the skyline and -30 for
the streets; they scroll at 0.04, 0.18 and 0.5 of the camera. Above the sky goes on in \`#12063c\`.
`;
