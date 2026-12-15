# S8 • Puppet Headbop

Run the following from the rudex-edit folder. Choose a new output directory. Set the last argument to the reference aspect, one of `1:1`, `9:16`, `16:9`, `4:3`, `3:4`, `4:5` or `source`.

```sh
node scripts/prepare-s8.js work my-edit 9:16
cd my-edit
npm install
npm run plan
npm run typecheck
npm run render:draft
```

The work directory contains `beatmap.json`, `track.wav`, `layers-manifest.json`, `puppet-parts/*.png` and either `pass1/layers-manifest.json` with its named background or `layers/background_clean.png`. Use matching canvas dimensions for body parts. Keep optional replacement heads outside the inspected folder.

The project copies the components, stores JSON in `src/data` and media in `public`. Composition length and FPS follow the audio map. The shorter output side is 1080 pixels. Choose the output ratio in `src/format.json`.

Change `DEFAULT_SCENE_PROPS` in `src/Root.tsx` before previewing. Use `preset: 'phrase'` for a four-beat nod, return, hold and counter-tilt. Enable `acts: true` for intro, buildup and drop. Supply `dropBackgroundFile` relative to public for a second plate. Leave it empty to retain one background. For a portrait loop retain the single-shot defaults.

The draft samples four beats around the drop or the midpoint if unmarked. Inspect it at normal speed and frame by frame. Check arms, neck, hair, layer seams and crop at maximum rotation. Local edge constraints do not include parent and camera transforms. Check again in Studio with FX enabled. Render with `npm run render`, then master and validate `out/raw.mp4` using the same FPS and map.
