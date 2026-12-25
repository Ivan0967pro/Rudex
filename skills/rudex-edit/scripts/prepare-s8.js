#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const skill = path.resolve(__dirname, '..');
const template = path.join(skill, 'templates', 's8-starter');
const { planScene } = require(path.join(template, 'src', 'timeline.cjs'));

function prepareS8(work, destination, aspect = 'source') {
  const dir = path.resolve(work), dest = path.resolve(destination);
  if (fs.existsSync(dest)) throw new Error('Choose a new project folder to preserve existing edits');
  const read = name => JSON.parse(fs.readFileSync(path.join(dir,name), 'utf8'));
  const map = read('beatmap.json');
  const manifest = read('layers-manifest.json');
  if (manifest.ok === false || manifest.errors?.length || !manifest.layers?.length) throw new Error('Invalid layer manifest');
  const plan = planScene(map, manifest.canvas, aspect);
  const jobs = [];
  const asset = (folder, file, target) => {
    if (!file || file.includes('/') || file.includes('\\') || file === '.' || file === '..') throw new Error('Expected a local asset filename');
    const baseDir = fs.realpathSync(path.join(dir, folder));
    const src = path.join(baseDir, file);
    if (!fs.existsSync(src)) throw new Error('Missing asset ' + file);
    const realSrc = fs.realpathSync(src);
    const rel = path.relative(baseDir, realSrc);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Asset escapes directory: ' + file);
    if (!fs.statSync(realSrc).isFile()) throw new Error('Missing asset ' + file);
    jobs.push([realSrc, target]);
  };
  asset('', 'track.wav','public/track.wav');
  for (const layer of manifest.layers) {
    if (!/\.png$/i.test(layer.file) ||
        !Number.isInteger(layer.width) || layer.width <= 0 || layer.width !== manifest.canvas.width ||
        !Number.isInteger(layer.height) || layer.height <= 0 || layer.height !== manifest.canvas.height) {
      throw new Error('Bad layer dimensions or format: '+layer.file);
    }
    asset('puppet-parts', layer.file, 'public/puppet-parts/'+layer.file);
  }
  const pass1 = path.join(dir, 'pass1/layers-manifest.json');
  if (fs.existsSync(pass1)) {
    const source = read('pass1/layers-manifest.json');
    if (source.ok === false || source.errors?.length) throw new Error('Invalid pass1 manifest');
    const bg = source.layers.find(l => l.role === 'background');
    if (!bg) throw new Error('Pass 1 is missing the background layer');
    asset('pass1',bg.file,'public/layers/background_clean.png');
  } else asset('layers','background_clean.png','public/layers/background_clean.png');
  // Validate all input paths before creating the project. Exclude local test installs.
  fs.cpSync(template,dest,{recursive:true,filter:p=> !['node_modules','out','.cache'].includes(path.basename(p))});
  fs.cpSync(path.join(skill,'components'),path.join(dest,'src/components'),{recursive:true});
  for (const [src,target] of jobs) {
    const file = path.join(dest,target);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.copyFileSync(src,file);
  }
  fs.mkdirSync(path.join(dest,'src/data'),{recursive:true});
  const save = (name,data) => fs.writeFileSync(path.join(dest,'src',name), JSON.stringify(data,null,2)+'\n');
  save('format.json',{aspect});
  save('data/beatmap.json',map);
  save('data/layers-manifest.json',{...manifest,sourceDir:'puppet-parts'});
  return plan;
}
module.exports = { prepareS8 };
if (require.main === module) {
  const [work,dest,aspect] = process.argv.slice(2);
  if (!work || !dest) throw new Error('Usage: node scripts/prepare-s8.js <work> <new-project> [source|1:1|9:16|16:9|4:3|3:4|4:5]');
  console.log(JSON.stringify(prepareS8(work,dest,aspect),null,2));
}
