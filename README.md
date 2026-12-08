# Pixel Studio for Playdate

A small web page for kids (and anyone) to make 1-bit pixel art for
[Playdate](https://play.date) games:

- **Turn a drawing into pixel art.** Scan or photograph a drawing, pick what it's for
  (title card, sprite, icon…), and slide **Darkness**, **Thicker lines** and **Remove
  specks** until it looks right. It finds the drawing on the paper and ignores the dark
  lines scanners leave at the edge.
- **Fix it up pixel by pixel** with black, white, see-through and fill. Undo, flip, zoom.
- **Save a PNG** that's ready for the Playdate SDK: only black, white and see-through.

Everything happens in your browser. Pictures are never uploaded anywhere. Your last
picture is kept in the browser's storage so a reload doesn't lose it.

## Sizes

| What | Size |
|---|---|
| Title card | 400 × 240 (the whole screen) |
| Game list card | 350 × 155 |
| Icon | 32 × 32 |
| Sprite | 16 × 16 |
| Big sprite | 32 × 32 |
| Tile | 8 × 8 |

## How the conversion works

Shrinking a big scan straight to a few hundred pixels breaks thin pen lines into dots.
So it:

1. Finds the drawing: the box around the big ink shapes, skipping dust and the paper edge.
2. Shrinks to 4× the final size by averaging each area, so a thin line turns gray instead
   of disappearing.
3. Optionally thickens the lines there (finer than a whole pixel).
4. Averages down to the final size and turns each pixel black or white at the
   **Darkness** cutoff, optionally with dot or pattern shading.
5. Removes leftover specks, and (for sprites) makes the white around the outside see-through.

All of this is in [`src/convert.js`](src/convert.js), with no browser code, so it's tested
in Node.

## Running it

No build step and no dependencies.

```sh
npm run serve   # then open http://localhost:8000
npm test        # node --test
```

It's published with GitHub Pages from `main`.

## License

MIT
