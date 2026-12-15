'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { planScene } = require('./src/timeline.cjs');
const map = require('./src/data/beatmap.json');
const manifest = require('./src/data/layers-manifest.json');
const plan = planScene(map, manifest.canvas, require('./src/format.json').aspect);
const args = ['render','src/index.ts','PuppetHeadbop','out/draft.mp4',
  '--frames=' + plan.start + '-' + plan.end, '--props=out/draft-props.json',
  '--codec=h264','--crf=18','--pixel-format=yuv420p'];
if (process.argv.includes('--plan')) console.log(JSON.stringify(plan, null, 2));
else {
  fs.mkdirSync('out', {recursive:true});
  fs.writeFileSync('out/draft-props.json', JSON.stringify({draftNoFx:true}));
  // npm places the project-local CLI on PATH. Only fixed flags and computed frame numbers enter cmd.
  const result = spawnSync('remotion', args, { stdio:'inherit', shell:process.platform === 'win32' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
