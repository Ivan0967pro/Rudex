"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {spawnSync} = require("node:child_process");
const edit = require("../skills/rudex-edit/scripts/rudex-edit-cli.js");
const layers = require("../skills/rudex-edit/scripts/nb3-layers.js");
const {prepareS8} = require("../skills/rudex-edit/scripts/prepare-s8.js");
const {planScene,stageAt} = require("../skills/rudex-edit/templates/s8-starter/src/timeline.cjs");
const physics = require("../skills/rudex-edit/components/compositing/puppetPhysics.ts");
const phone = require("../skills/rudex/phone-engine/rudex-phone.js");
const desktop = require("../skills/rudex/pc-engine/rudex-pc-unix.js");

function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rudex-qa-"));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  return dir;
}
const source = {
  audio:{target_fps:60,duration_sec:19.008},
  tempo:{bpm:105.5,beat_period_ms:568.72},
  structure:[{label:"intro",start_sec:0,end_sec:9.1891},{label:"drop",start_sec:9.1891,end_sec:19.008}],
  primary_drop:{time:9.1891,frame:551,is_primary:true},
  drops:[{time:9.1791,frame:551,is_primary:true}],
  beats:[{time:9.1891,frame:551,strength:1,tier:"T1_DROP",bar_pos:1}],
  pauses:[{start_sec:0.1,end_sec:0.3,reentry_frame:18}]
};
const map = (more={})=>edit.generateBeatmapV2(source,{style:"puppet-headbop",fps:30,...more});

test("Neon | FPS changes recompute all frame indices without mutating the source",()=>{
  for(const fps of [24,30,60,120]) {
    const m=map({fps});
    for(const row of [m.primary_drop,m.drops[0],m.beats[0]]) assert.equal(row.frame,Math.round(9.1891*fps));
    assert.equal(m.pauses[0].reentry_frame,Math.round(0.3*fps));
    assert.equal(m.events.filter(e=>e.action==="cut").length,0);
  }
  assert.equal(source.beats[0].frame,551);
  assert.throws(()=>map({fps:-2}),/fps/);
  assert.throws(()=>map({style:"invented"}),/style/);
});
test("Neon | manual cue moves sections and preserves a contiguous timeline",()=>{
  for(const time of [0,0.12,8.5,18.9]) {
    const m=map({manualDropSec:time});
    assert.equal(m.primary_drop.frame, Math.round(time*30));
    assert.equal(m.drops.filter(d=>d.is_primary).length,1);
    assert.equal(m.structure.find(s=>s.label==="drop").start_sec,time);
    let end=0;
    for(const s of m.structure){assert.equal(s.start_sec,end);assert.ok(s.end_sec>s.start_sec);end=s.end_sec;}
    assert.equal(end,19.008);
  }
  assert.throws(()=>map({manualDropSec:20}),/drop-sec/);
});
test("Neon | drop-centred drafts, short tracks and optional scene acts",()=>{
  const canvas={width:720,height:1280};
  const p=planScene(map(),canvas);
  assert.deepEqual([p.width,p.height,p.durationInFrames,p.start,p.end],[1080,1920,570,242,309]);
  const p2=planScene(map({fps:60}),canvas,"16:9");
  assert.deepEqual([p2.width,p2.height,p2.durationInFrames],[1920,1080,1140]);
  assert.equal(stageAt(p,0,true).intensity,0.42);
  assert.equal(stageAt(p,275,true).afterDrop,false);
  assert.equal(stageAt(p,276,true).afterDrop,true);
  assert.equal(stageAt(p,276,false).afterDrop,false);
  const tiny=planScene({audio:{duration_sec:0.01,target_fps:60}},canvas,"1:1");
  assert.deepEqual([tiny.start,tiny.end,tiny.hasDrop],[0,0,false]);
  assert.equal(stageAt(tiny,0,true).intensity,1);
});
test("Neon | prepare an S8 project from numbered PNG files and run draft plan offline",t=>{
  const dir = temp(t), project=path.join(dir,"new project");
  for (const sub of ["pass1","puppet-parts"]) fs.mkdirSync(path.join(dir,sub));
  const png=layers.encodePngRgba(16,16,Buffer.alloc(16*16*4,255));
  const alpha=Buffer.alloc(16*16*4);alpha.fill(255,200,600);
  fs.writeFileSync(path.join(dir,"puppet-parts/01_head_face.png"),layers.encodePngRgba(16,16,alpha));
  fs.writeFileSync(path.join(dir,"pass1/01_background_clean.png"),png);
  for(const [sub,name] of [["pass1","pass1/layers-manifest.json"],["puppet-parts","layers-manifest.json"]])
    layers.inspectLayersDir(path.join(dir,sub),{manifestPath:path.join(dir,name)});
  fs.writeFileSync(path.join(dir,"beatmap.json"),JSON.stringify(map()));
  edit.writePcm16Wav(path.join(dir,"track.wav"),new Float32Array(22050),22050);
  prepareS8(dir,project,"9:16");
  assert.deepEqual(fs.readFileSync(path.join(project,"public/layers/background_clean.png")),png);
  assert.ok(fs.existsSync(path.join(project,"src/components/compositing/puppetPhysics.ts")));
  const plan=spawnSync(process.execPath,["draft.cjs","--plan"],{cwd:project,encoding:"utf8"});
  assert.equal(plan.status,0,plan.stderr);
  assert.equal(JSON.parse(plan.stdout).start,242);
  assert.throws(()=>prepareS8(dir,project),/new project/);
});
test("Neon | spring velocity is continuous at the hit and at the start of anticipation",()=>{
  const h=0.0001;
  for(const f of [x=>physics.smoothBeatEnvelope(x,115,95),x=>physics.smoothDampedSpring(x,115,155,17)]) {
    for(const x of [-115,0]) assert.ok(Math.abs((f(x+h)-2*f(x)+f(x-h))/h)<0.00001);
  }
  assert.equal(physics.smoothBeatEnvelope(95,115,95),0.5);
});
test("Neon | contained canvas alignment, hierarchy and phrase",()=>{
  assert.deepEqual(physics.fitPuppetCanvas(1080,1920,1000,1000),{top:420,left:0,width:1080,height:1080});
  const args={canvasWidth:1080,canvasHeight:1920,beatPeriodMs:500,timeMs:1000,beats:[0,1,2,3].map(i=>({timeMs:i*500,strength:1,barPos:i+1})),layers:[{name:"head",role:"head",pivot:[0.5,0.6]}]};
  const held=physics.solvePuppetHierarchy({...args,preset:"phrase"})[0];
  const base=physics.solvePuppetHierarchy(args)[0];
  assert.ok(Math.abs(held.localPose.tyPx)<Math.abs(base.localPose.tyPx));
  assert.throws(()=>physics.solvePuppetHierarchy({...args,layers:[...args.layers,...args.layers]}),/Duplicate/);
  assert.throws(()=>physics.solvePuppetHierarchy({...args,layers:[{name:"one",parent:"two"},{name:"two",parent:"one"}]}),/cycle/);
});
test("Neon | Android can reach the last physical pixel and rejects stale image points",()=>{
  const s={physicalSize:[1080,2400],imageSize:[540,1200]};
  assert.deepEqual(phone.scaleCoord(1000,1000,"norm1000",s),{x:1079,y:2399});
  assert.deepEqual(phone.scaleCoord(500,500,"norm1000",s),{x:540,y:1200});
  assert.deepEqual(phone.scaleCoord(539,1199,"image",s),{x:1078,y:2398});
  assert.throws(()=>phone.scaleCoord(540,5,"image",s),/outside/);
  assert.throws(()=>phone.scaleCoord(3,5,"image",s,[0,0]),/image_size/);
  assert.throws(()=>phone.scaleCoord(4,1001,"norm1000",s),/0..1000/);
});
test("Neon | Unix pointer mapping includes final pixel and preserves negative desktop coordinates",t=>{
  const eng=desktop.createEngine({platform:"darwin", env:{AGY_STUDIO_USER_DATA:temp(t),PATH:"/usr/bin"},execFileSync:(bin,args)=>bin==="which"?"/usr/bin/"+args[0]:""});
  const hover=(coord_space,x,y)=>eng.executeTool("desktop_run",{script:"hover "+x+" "+y,coord_space,background:false}).results[0];
  const edge=hover("norm1000",1000,1000);
  assert.deepEqual([edge.x,edge.y],[1919,1079]);
  assert.equal(hover("screen",-220,50).x,-220);
});
test("Neon | RU/EN video settings have a true status and omit the raw Gemini brief builder", t=>{
  const core=require("../skills/rudex/resources/rudex-v5-core.js"), ui=require("../skills/rudex/resources/rudex-v5-ui.js");
  const old=global.rv5EscapeHtml; global.rv5EscapeHtml=core.rv5EscapeHtml;
  t.after(()=>{if(old===undefined)delete global.rv5EscapeHtml;else global.rv5EscapeHtml=old;});
  const ctx={isRu:true,videoEdit:{enabled:true}};
  const ruHtml=ui.rv5RenderVideoEditTabHtml(ctx);
  assert.match(ruHtml,/Статус не проверен/);
  assert.doesNotMatch(ruHtml,/Запрос для Gemini|rx-edit-form|video-edit-copy/);
  const bad=ui.rv5RenderVideoEditTabHtml({...ctx,videoEditStatus:{ok:true,hasFfmpeg:false}});
  assert.match(bad,/Требует проверки/);assert.doesNotMatch(bad,/Активно · rudex-edit/);
  const enHtml=ui.rv5RenderVideoEditTabHtml({...ctx,isRu:false,videoEditStatus:{ok:true,hasNode:true,hasFfmpeg:true,hasFfprobe:true,cliReady:true,templateReady:true,skillActive:true}});
  assert.match(enHtml,/Active · rudex-edit/);
  assert.doesNotMatch(enHtml,/Brief for Gemini|Copy brief/);
});
test("Neon | moving video with digital silence, wrong fps and truncated timeline fails QA",t=>{
  if(spawnSync("ffmpeg",["-version"]).status!==0 || spawnSync("ffprobe",["-version"]).status!==0) return t.skip("FFmpeg/FFprobe unavailable");
  const dir=temp(t), video=path.join(dir,"silent.mp4"), beatmapPath=path.join(dir,"map.json");
  fs.writeFileSync(beatmapPath,JSON.stringify(map()));
  const r=spawnSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=s=160x90:r=24:d=2","-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t","2","-c:v","libx264","-c:a","aac",video]);
  assert.equal(r.status,0,String(r.stderr));
  const {report}=edit.validateRender(video,{beatmapPath,outDir:dir});
  assert.equal(report.ok,false);
  assert.match(report.issues.join(" "),/silent/);
  assert.match(report.issues.join(" "),/FPS mismatch/);
  assert.match(report.issues.join(" "),/duration mismatch/);
});
test("Neon | C uses actual attacks, E adds an offbeat without a cut, A retains the beat grid",()=>{
  const marker = time=>({time,strength:0.85,tier:"T2_MAJOR",dominant_band:"bass"});
  const data = {...source,pauses:[],beats:[1,1.5,2].map(marker),transients:[1.03,1.26,1.5,2].map(marker)};
  const events=school=>edit.generateBeatmapV2(data,{school,style:"puppet-headbop",fps:30}).events;
  assert.deepEqual(events("A").map(e=>e.audio_time),[1,1.5,2]);
  assert.deepEqual(events("C").map(e=>e.audio_time),[1.03,1.26,1.5,2]);
  assert.deepEqual(events("E").map(e=>e.audio_time),[1,1.26,1.5,2]);
  assert.equal(events("E")[1].action,"intra_shot_hit");
  assert.equal(events("E")[1].grid_relation,"syncopated_16th");
});
