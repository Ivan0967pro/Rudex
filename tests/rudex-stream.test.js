"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {createLiveStream} = require("../skills/rudex/pc-engine/live-stream");
const line = seq => JSON.stringify({seq, button:"Test click",before:state(seq-1),expect:state(seq)})+"\n";
const state = n => "Result"+String(n).padStart(3,"0");
const ok = {ok:true,live_status:"matched",after_hwnd:17,steps_completed:1};
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const mock = options => createLiveStream({hwnd:17,approve:()=>true,callTool:async()=>ok,...options});

test("Stream waits for a gap, acts on complete lines before EOF and drops overlapping replays", async()=>{
  const seen=[];
  const s=mock({callTool:async (name,a)=>{seen.push(a.live_expect);return ok;}});
  const a=line(1), b=line(2);
  s.push(5,a.slice(5)); s.push(0,a.slice(0,4)); await delay(1);
  assert.deepEqual(seen,[]);
  s.push(4,a.slice(4,8)); await delay(1);
  assert.deepEqual(seen,[state(1)]);
  s.push(0,a+b); s.push(a.length,b);
  assert.equal((await s.finish()).length,2);
  assert.deepEqual(seen,[state(1),state(2)]);
});
test("A denied, aborted, failed, stale, diverging or unverified action never starts the next step",async()=>{
  for (const status of ["denied","cancel","unconfirmed","stale","error","empty-error","diverged"]) {
    let calls=0;
    const s=mock({approve:()=>status!=="denied",callTool:async()=>{
      calls++;
      if(status==="error")throw Error("transport");
      if(status==="empty-error")throw null;
      if(status==="stale")return {...ok,after_hwnd:18};
      return {...ok,live_status:"timeout"};
    }});
    s.push(0,line(1)+line(2));
    if(status==="cancel")s.cancel();
    if(status==="diverged")assert.throws(()=>s.push(0,"X"),/DIVERGED/);
    await assert.rejects(s.finish());
    assert.equal(calls,["cancel","denied","diverged"].includes(status)?0:1);
  }
});
test("Stream rejects arbitrary tools, gaps at EOF, late approval and duplicate sequence",async()=>{
  const a=mock();a.push(0,line(1).trimEnd());await assert.rejects(a.finish(),/INCOMPLETE/);
  const b=mock();assert.throws(()=>b.push(0,line(1)+line(1)),/INVALID_STEP/);
  assert.throws(()=>mock().push(0,'{"seq":1,"op":"shell"}\n'),/INVALID_STEP/);
  assert.throws(()=>mock().push(32768,"x"),/INVALID_DELTA/);
  const c=new AbortController();let called=false;
  const s=mock({signal:c.signal,approve:async()=>{c.abort();return true;},callTool:()=>{called=true;}});
  s.push(0,line(1));await assert.rejects(s.finish(),/CANCELLED/);assert.equal(called,false);
});

test("Windows fixture: real MCP, three verified clicks, stale precondition and no replay",
  {skip: process.platform!=="win32" || process.env.RUDEX_WINDOW_TEST!=="1",timeout:35000}, async t=>{
  const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
  const {spawn,execFileSync}=require("node:child_process");
  const {createInterface}=require("node:readline");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rudex-flow-"));
  const opts={cwd:dir,env:{...process.env,AGY_STUDIO_USER_DATA:dir},windowsHide:true,timeout:30000};
  const bin=path.resolve(__dirname,"../skills/rudex/pc-engine/bin");
  for(const name of ["rudex-pc.exe","Interop.UIAutomationClient.dll"])fs.copyFileSync(path.join(bin,name),path.join(dir,name));
  const children=[];
  t.after(async()=>{
    for(const p of children) p.stdin.end();
    await Promise.all(children.map(p=>p.exitCode!==null?null:new Promise(resolve=>p.once("close",resolve))));
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  execFileSync(path.join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319/csc.exe"),
    ["/nologo","/platform:x64","/r:rudex-pc.exe","/r:System.Drawing.dll","/r:System.Windows.Forms.dll","/out:fixture.exe",path.join(__dirname,"WindowBench.cs")],opts);
  const open=(name,args)=>{
    const p=spawn(path.join(dir,name),args,opts);
    p.stderr.resume();children.push(p);
    return createInterface({input:p.stdout})[Symbol.asyncIterator]();
  };
  const form=open("fixture.exe",["1","--stream"]);
  const hwnd=Number((await form.next()).value);
  assert.ok(Number.isSafeInteger(hwnd)&&hwnd>0);
  const io=open("rudex-pc.exe",["--mcp"]);
  let id=0;
  async function rpc(method,params){
    children[1].stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method,params})+"\n");
    const reply=JSON.parse((await io.next()).value);
    assert.equal(reply.id,id);assert.ok(reply.result);
    return reply.result;
  }
  await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"rudex-fixture",version:"1"}});
  children[1].stdin.write(JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})+"\n");
  const schema=(await rpc("tools/list",{})).tools.find(x=>x.name==="desktop_run");
  assert.ok(schema.inputSchema.properties.after.enum.includes("live"));
  assert.equal(schema.inputSchema.properties.dialog, undefined);
  assert.equal(schema.inputSchema.properties.say, undefined);
  const click=async args=>rpc("tools/call",{name:"desktop_run",arguments:args});
  const approve=step=>step.button==="Test click" && step.before===state(step.seq-1) && step.expect===state(step.seq);
  const run=async (streaming,base)=>{
    let first=0;
    const begin=performance.now();
    const s=createLiveStream({hwnd,approve:step=>approve({...step,seq:step.seq+base}),
      callTool:async(name,args)=>{
        const r=await click(args);
        if(r.isError)throw Error(r.content[0].text.slice(0,350));
        if(!first)first=performance.now()-begin;
        return r;
      }});
    let all="";
    for(let i=1;i<=3;i++){
      await delay(100);
      const cmd=JSON.stringify({...JSON.parse(line(i+base)),seq:i})+"\n";
      if(streaming){s.push(all.length,cmd);s.push(all.length,cmd);}
      all+=cmd;
    }
    if(!streaming)s.push(0,all);
    assert.equal((await s.finish()).length,3);
    return [Math.round(first),Math.round(performance.now()-begin)];
  };
  await delay(350);
  // Same synthetic producer timing, same MCP. Counterbalanced order.
  await run(false,0); // warm both the process and first UIA lookup
  for(let i=0;i<10;i++) {
    const streaming=(i%4===1||i%4===2);
    t.diagnostic(JSON.stringify({streaming,ms:await run(streaming,(i+1)*3)}));
  }
  const attempt=async(before,expect,name="Test click",extra={})=>JSON.parse((await click({
    hwnd,after:"live",live_expect:expect,actions:[{op:"click_exact",name,before}],...extra
  })).content[0].text);
  for(const bad of [await attempt(state(1),state(34)),await attempt(state(33),state(33)),
    await attempt(state(33),state(34),"Nonexistent"),await attempt(state(33),state(34),"Test click",{background:false})])
    assert.equal(bad.ok,false);
  const refusal=await attempt(state(33),"Not present","Test click",{after_wait_ms:70});
  assert.equal(refusal.ok,false);
  assert.equal(refusal.live_status,"unconfirmed");
  assert.equal(refusal.steps_completed,1);
  assert.match(refusal.after_dsl,/Result034/);
  assert.equal((await attempt(state(34),state(35))).live_status,"matched");
});
