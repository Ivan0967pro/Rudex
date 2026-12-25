"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { createPartner, queue, run, resolveBin, validateProject } = require("../skills/rudex-codex/scripts/bridge");
const { routes, health } = require("../skills/rudex/scripts/guide");
const voice = require("../skills/rudex/resources/rudex-optimizer");
const root = path.resolve(__dirname, "..");
const bridge = path.join(root, "skills/rudex-codex/scripts/bridge.js");
const chat = "12345678-1234-4123-a123-123456789abc";
function scratch(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-совместный проект-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries:5, retryDelay:100 }));
  return d;
}

test("Partner routes bilingual tasks to existing implementation, skill and test paths", () => {
  for (const [q, id] of Object.entries({ "управление ПК": "pc", "ускорить клики": "pc", "проверь впс": "ssh",
    "Android TV":"phone","спроси кодекс":"codex","диктовка":"voice","профили":"agent","тема":"theme","монтаж":"edit" })) {
    assert.equal(routes(q)[0]?.id, id, q);
  }
  assert.deepEqual(routes("unknown-xyz"), []);
  for (const t of routes()) for (const k of ["skill","source","tests"]) assert.ok(fs.statSync(path.join(root,t[k])).isFile(), t[k]);
});

test("Partner diagnostics distinguish source, configured, disabled, unreadable and missing without leaking values", t => {
  const d = scratch(t), cfg = path.join(d, ".gemini/config"), plugin = path.join(cfg,"plugins/rudex");
  assert.equal(health(d).installed, null);
  fs.mkdirSync(plugin, { recursive: true });
  fs.writeFileSync(path.join(plugin,"plugin.json"), JSON.stringify({ name: "rudex", version: "1.0.0" }));
  fs.writeFileSync(path.join(plugin,"mcp_config.json"), JSON.stringify({ mcpServers: {
    pc:{ command:"private-value", disabled:true }, phone:{ command:"node" }, ssh:{} } }));
  fs.writeFileSync(path.join(cfg,"mcp_config.json"), JSON.stringify({ mcpServers:{rudex_codex:{ command: "secret-location" }} }));
  const r = health(d);
  assert.equal(r.liveProbe, false);
  assert.equal(r.installed, "1.0.0");
  assert.deepEqual(Object.values(r.servers), ["отключён","настроен","неполная запись","нет записи"]);
  assert.doesNotMatch(JSON.stringify(r), /private-value|secret-location/);
  fs.writeFileSync(path.join(cfg,"mcp_config.json"), "{bad");
  assert.match(health(d).warnings.join(" "), /Global MCP/);
});

function turn(thread, text) {
  return [
    { type:"thread.started", thread_id:thread },
    { type:"turn.started" },
    { type:"item.completed", item:{type:"command_execution", aggregated_output:"PRIVATE_SENTINEL"} },
    { type:"item.completed", item:{type:"agent_message", text} },
    { type:"turn.completed", usage:{ input_tokens:91, output_tokens:10, other:"PRIVATE_SENTINEL" } }
  ].map(e => JSON.stringify(e)).join("\n");
}

test("Partner starts saved Astra threads, resumes by exact id across MCP restarts and keeps prompts off argv", async t => {
  const dir = scratch(t), storage = path.join(dir, "routing"), calls = [];
  const other = "aaaaaaaa-1234-4123-a123-123456789abc";
  const config = { binary:"mock", project:dir, storage, execute:async (bin,args,input,opts) => {
    calls.push({args,input});
    assert.equal(bin,"mock");
    assert.equal(opts.cwd,fs.realpathSync(dir));
    assert.deepEqual(args.slice(0,5),["--no-daemon","exec","--ignore-user-config","--sandbox","read-only"]);
    assert.equal(args.at(-1),"-");
    assert.equal(args[args.indexOf("--model")+1],"gpt-6.3-astra");
    assert.ok(args.includes("--json"));
    assert.equal(args.includes("--no-subagents"), !args.includes("resume"),
      "Codex CLI accepts --no-subagents only on a fresh prompt");
    assert.doesNotMatch(args.join(" "),/notAnArg|--ephemeral|--last/);
    return turn(calls.length===2 ? other : chat,"ответ "+calls.length);
  }};
  const base = {workspace:dir,task:"studio"};
  let ask = createPartner(config);
  const first = await ask({ ...base, newTask:true, message:"аудит ; $notAnArg", context:"Код $notAnArg" });
  assert.equal(first.thread,chat);
  assert.notEqual(first.dialog,chat);
  assert.equal(first.link,"codex://threads/"+chat);
  assert.equal(first.requestedEffort,"high");
  assert.ok(calls[0].args.includes('model_reasoning_effort="high"'));
  assert.ok(calls[0].input.includes("Код $notAnArg"));
  assert.deepEqual(first.usage,{input_tokens:91,output_tokens:10});
  assert.doesNotMatch(JSON.stringify(first),/PRIVATE_SENTINEL/);
  const second = await ask({...base,newTask:true,message:"другая задача"});
  assert.equal(second.requestedEffort,"medium");
  assert.ok(!calls[1].args.includes("resume"));
  assert.notEqual(first.dialog,second.dialog);
  ask = createPartner(config);
  await assert.rejects(ask({ ...base,message:"ещё", dialog:chat }),/UNKNOWN_DIALOG/);
  const more = await ask({...base,message:"уточнение",dialog:first.dialog,effort:"medium"});
  assert.equal(more.contextTurns,2);
  assert.equal(more.reply,"ответ 3");
  assert.deepEqual(calls[2].args.slice(-3),["resume",chat,"-"]);
  assert.ok(calls[2].args.includes('model_reasoning_effort="medium"'));
  assert.doesNotMatch(calls[2].input,/notAnArg|ответ 1|другая задача/);
  assert.doesNotMatch(fs.readFileSync(path.join(storage,first.dialog+".json"),"utf8"),/уточнение|ответ|notAnArg/);
  const wrong = createPartner({...config,execute:async()=>turn(other,"wrong")});
  await assert.rejects(wrong({...base,message:"ещё",dialog:first.dialog}),/THREAD_MISMATCH/);
});

test("Gemini can share only its own matching excerpts from the selected project", async t => {
  const project=scratch(t), file=path.join(project,"main.js"), calls=[];
  fs.writeFileSync(file,"// DO_NOT_FORWARD\r\nconst version = 42;\r\nrun();\r\n");
  const ask=createPartner({project,binary:"mock",execute:async (_,args,text)=>{
    calls.push(text);
    return turn(chat,"42");
  }});
  const req={workspace:project,newTask:true,task:"read",message:"Version?"};
  const src={path:"main.js",text:"const version = 42;\nrun();"};
  const result=await ask({...req,sources:[src]});
  assert.deepEqual(result.verifiedSources,[{path:"main.js",line:2}]);
  assert.match(calls[0],/const version = 42/);
  assert.doesNotMatch(calls[0],/DO_NOT_FORWARD/);
  for (const name of ["../main.js","/main.js","C:/main.js",".env","auth.json","x/../../a.js","missing.js"]) {
    await assert.rejects(ask({...req,sources:[{...src,path:name}]}),/SOURCE/);
  }
  await assert.rejects(ask({...req,sources:[{...src,text:"password=demo"}]}),/SENSITIVE/);
  await assert.rejects(ask({...req,context:"x".repeat(48000),sources:[src]}),/CONTEXT_TOO_LONG/);
  fs.writeFileSync(file,"const version = 43;");
  await assert.rejects(ask({...req,sources:[src]}),/SOURCE_CHANGED/);
  assert.equal(calls.length,1);
});

test("Partner never treats a partial, failed or malformed stream as an answer", async t => {
  for (const [raw,error] of [
    ["private log",/INVALID_STREAM/],
    [turn(chat,"partial").split("\n").slice(0,-1).join("\n"),/INCOMPLETE_TURN/],
    [turn(chat,""),/EMPTY_REPLY/],
    [JSON.stringify({type:"turn.failed",error:{message:"usage_limit PRIVATE_SENTINEL"}}),/CODEX_USAGE_LIMIT/],
  ]) {
    const dir=scratch(t);
    const ask = createPartner({binary:"mock",project:dir,execute:async()=>raw});
    await assert.rejects(ask({workspace:dir,task:"test",newTask:true,message:"check"}),e=>error.test(e.message)&&!e.message.includes("PRIVATE_SENTINEL"));
  }
});

test("Partner rejects unsupported inputs, concurrent work and secret pastes before invoking", async t => {
  const dir=scratch(t), base={workspace:dir,task:"tests",newTask:true};
  let calls = 0, release;
  const ask = createPartner({binary:"mock",project:dir,execute:() => new Promise(resolve => {calls++;release=resolve;})});
  for (const bad of [null, {}, {message:" "}, {message:"x".repeat(16001)}, {message:"hello",project:"C:/"},
    {message:"x",context:"password=example"}, {message:"x",effort:"ultra"}, {message:"x",model:"other"},
    {message:"Authorization: Bearer example"}, {message:"ok",dialog:chat}, {message:"ok",cmd:"arbitrary"}])
    await assert.rejects(ask(bad ? {...base,...bad} : bad));
  assert.equal(calls,0);
  const p = ask({...base,message:"один"});
  await assert.rejects(ask({message:"два"}),/BUSY/);
  release(turn(chat,"ок"));
  await p;
  assert.equal(calls,1);
  assert.throws(() => validateProject("."),/ABSOLUTE/);
  assert.throws(() => resolveBin({PATH:".",RUDEX_CODEX_BIN:"local.cmd"}),/NOT_FOUND/);
});

test("Partner queue preview never launches a process and explicit send cannot select a different chat", async () => {
  const calls = [];
  const execute = async (...args) => { calls.push(args); return ""; };
  const msg = "Обсудить результаты";
  const preview = await queue(chat,msg,false,execute,"mock");
  assert.equal(preview.status,"preview");
  await assert.rejects(queue("latest",msg,true,execute,"mock"),/UUID/);
  await assert.rejects(queue(chat,"api_key=test",true,execute,"mock"),/SENSITIVE/);
  assert.equal(calls.length,0);
  assert.equal((await queue(chat,msg,true,execute,"mock")).status,"queued");
  assert.deepEqual(calls[0][1],["queue","--thread",chat,"--message",preview.text]);
  assert.equal(calls[0][3].allowEmpty,true);
});

test("Partner transport handles UTF-8, early exit, cancellation, timeout and excessive output", async () => {
  const invoke = (src,opts) => run(process.execPath, ["-e",src], "ёж ✨",opts);
  assert.equal(await invoke("process.stdin.pipe(process.stdout)"),"ёж ✨");
  await assert.rejects(invoke("process.exit(0)"),/EMPTY_REPLY/);
  await assert.rejects(invoke("console.error('test');process.exit(2)"),/CODEX_FAILED/);
  await assert.rejects(invoke("process.stdout.write('a'.repeat(65000))"),/OUTPUT_TOO_LONG/);
  await assert.rejects(invoke("setInterval(()=>{},100)", {timeout:45}),/TIMEOUT/);
  const controller = new AbortController();
  const promise = invoke("setInterval(()=>{},100)",{signal:controller.signal});
  controller.abort();
  await assert.rejects(promise,/CANCELLED/);
});

test("Partner MCP stdio initializes without a CLI, exposes no tools and denies consultation while disabled", () => {
  const frames = [
    {method:"initialize",params:{protocolVersion:"2025-11-25"}},
    {method:"tools/list"}, {method:"tools/call",params:{name:"queue",arguments:{}}},
    {method:"tools/call",params:{name:"codex_consult",arguments:{message:""}}}
  ].map((v,id) => JSON.stringify({jsonrpc:"2.0",id,...v})).join("\n");
  const child = spawnSync(process.execPath,[bridge,"mcp"],{input:frames+"\n",encoding:"utf8",timeout:6000,windowsHide:true,
    env:{...process.env,RUDEX_CODEX_BIN:"invalid"}});
  assert.equal(child.status,0,child.stderr);
  const res = child.stdout.trim().split("\n").map(v=>JSON.parse(v)).sort((a,b)=>a.id-b.id);
  assert.equal(res[0].result.protocolVersion,"2025-11-25");
  assert.deepEqual(res[1].result.tools.map(t=>t.name),[]);
  assert.equal(res[2].error.code,-32602);
  assert.equal(res[3].result.isError,true);
});

test("Partner MCP positive round trip carries one prior turn through the actual stdio decoder", async t => {
  const { spawn } = require("node:child_process");
  const { createInterface } = require("node:readline");
  const workspace=scratch(t), base={workspace,task:"MCP"};
  const harness = [
    "const {createPartner,serve}=require(process.argv[1]);",
    "serve(createPartner({binary:'fixture',project:process.argv[2],execute:async (_,args,input)=>{",
    "const answer=args.includes('resume')?'Проект → Вопрос':'Проект';",
    "if(args.includes('resume') && args.at(-2)!=='"+chat+"')throw Error('wrong thread');",
    "return ("+turn.toString()+")('"+chat+"',answer);}}), () => true);"
  ].join("\n");
  const child = spawn(process.execPath, ["-e",harness,bridge,workspace], { windowsHide:true, timeout:8000, stdio:"pipe" });
  t.after(() => child.kill());
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  async function send(id,method,params) {
    child.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n");
    const r = JSON.parse((await lines.next()).value);
    assert.equal(r.id,id);
    return r.result;
  }
  const init = await send(1,"initialize",{protocolVersion:"2025-06-18"});
  assert.equal(init.serverInfo.name,"rudex-codex");
  const a = await send(2,"tools/call",{name:"codex_consult",arguments:{...base,newTask:true,message:"Проект"}});
  const first = JSON.parse(a.content[0].text);
  const b = await send(3,"tools/call",{name:"codex_consult",arguments:{...base,message:"Вопрос",dialog:first.dialog}});
  const second = JSON.parse(b.content[0].text);
  assert.equal(second.reply,"Проект → Вопрос");
  assert.equal(second.contextTurns,2);
  assert.equal(second.thread,first.thread);
  assert.equal(second.requestedModel,"gpt-6.3-astra");
  child.stdin.end();
});

test("Partner respects Rudex profile, direct and wrapped MCP, without running a model", t => {
  const home = scratch(t);
  const hook = path.join(root,"skills/rudex/scripts/rudex-hook.js");
  for (const flag of ["agy_studio_tool_policy.flag","agy_studio_agent_profile.flag"]) fs.writeFileSync(path.join(home,flag),"1");
  for (const [settings,want] of [[{subagents:"off"},"deny"],[{safetyMode:"readonly"},"deny"],[{safetyMode:"cautious"},"force_ask"],[{subagents:"auto"},"allow"]]) {
    const store = {lastActiveChatKey:chat,chats:{[chat]:{agentProfile:{enabled:true,...settings},updatedAt:Date.now()}}};
    fs.writeFileSync(path.join(home,"agy_studio_chats.json"),JSON.stringify(store));
    for (const toolCall of [{name:"mcp_rudex_codex_codex_consult",args:{}},
      {name:"call_mcp_tool",args:{ServerName:"rudex_codex",ToolName:"codex_consult",Arguments:{}}}]) {
      const r = spawnSync(process.execPath,[hook,"--event=PreToolUse"], {encoding:"utf8",timeout:6000,windowsHide:true,
        input: JSON.stringify({hookEventName:"PreToolUse",conversationId:chat,stepIdx:2,toolCall}),
        env:{...process.env, AGY_STUDIO_USER_DATA:home, HOME:home, USERPROFILE:home}});
      assert.equal(r.status,0,r.stderr);
      assert.equal(JSON.parse(r.stdout).decision,want,r.stdout);
    }
  }
});

test("Voice cleanup protects code, line boundaries and negations and stays opt-in", () => {
  const src = "эй ди би , ВПС и эс эс эйч через эм си пи.\r\nнет нет 42 42 " +
    "\x60гитхаб  ру декс\x60 https://example.test/рудекс C:\\рудекс\\адб «ру декс»";
  const out = "ADB, VPS и SSH через MCP.\r\n" + src.split("\r\n")[1];
  assert.equal(voice.cleanDictationText(src),out);
  assert.equal(voice.cleanDictationText(out),out);
  assert.equal(voice.cleanDictationText("кодекс РФ и оупен эй ай кодекс"), "кодекс РФ и OpenAI Codex");
  assert.equal(voice.cleanDictationText("\x60\x60\x60\n  рудекс ,\n\x60\x60\x60"),"\x60\x60\x60\n  рудекс ,\n\x60\x60\x60");
  const frame = JSON.stringify({type:"data",payload:{transcription:{text:src}}});
  assert.equal(voice.cleanIncomingWsTranscriptionFrame(frame,false),frame);
  assert.equal(JSON.parse(voice.cleanIncomingWsTranscriptionFrame(frame,true)).payload.transcription.text,out);
  assert.equal(voice.DEFAULT_OPTIMIZATION_SETTINGS.voiceTextCleanup,false);
  assert.doesNotThrow(() => new (require("node:vm").Script)(voice.buildMainWorldVoicePatchScript({voiceTextCleanup:true})));
});

test("Rudex queue approval is bound to the preview, expires and cannot be reused", async () => {
  let time = 0, calls = 0;
  const enqueue = require(bridge).createQueue(async (_,msg,send) => { if (send) calls++; return {msg}; }, () => time);
  const a = {thread:chat, message:"обсудить"};
  const p = await enqueue(a);
  await assert.rejects(enqueue({...a,message:"другое",confirmation:p.confirmation}), /PREVIEW/);
  time += 120001;
  await assert.rejects(enqueue({...a,confirmation:p.confirmation}), /PREVIEW/);
  const b = {...a,confirmation:(await enqueue(a)).confirmation};
  await enqueue(b);
  await assert.rejects(enqueue(b), /PREVIEW/);
  assert.equal(calls,1);
});

test("Rudex Studio renders the optional Codex control separately from appearance", () => {
  const ui = require("../skills/rudex/resources/rudex-v5-ui.js");
  const ctx = {agentSubTab:"codex-link",isRu:true};
  const off = ui.rv5RenderAgentHubTabHtml(ctx);
  assert.match(off,/aria-checked="false"/);
  assert.doesNotMatch(off,/codex-link-check/);
  const on = ui.rv5RenderAgentHubTabHtml({...ctx,codexLink:true,codexStatus:{registered:true,cli:true}});
  assert.match(on,/aria-checked="true"/);
  assert.match(on,/CLI найден/);
  assert.match(on,/codex-link-check/);
  const last = {updated:Date.now(),requestedModel:"gpt-6.3-astra",requestedEffort:"high",verification:"unverified"};
  const card = ui.rv5RenderAgentHubTabHtml({...ctx,codexLink:true,codexStatus:{registered:true,last}});
  assert.match(card,/Модель и уровень не подтверждены/);
  assert.match(card,/copy-codex-link/);
});

test("Rudex lifecycle in isolated profile keeps Codex off, toggles, upgrades and revokes without global edits", async t => {
  const tmp = scratch(t), config = path.join(tmp,"config"), userDataDir = path.join(tmp,"data");
  const opened = [];
  const pluginsBase = path.join(config,"plugins"), plugin = path.join(pluginsBase,"rudex");
  const settings = path.join(userDataDir,"agy_studio_settings.json");
  const globalFile = path.join(config,"mcp_config.json");
  fs.mkdirSync(config); fs.mkdirSync(userDataDir);
  fs.writeFileSync(globalFile,'{"mcpServers":{"other":{}}}');
  for (const [k,v] of Object.entries({RUDEX_AGY_CONFIG_DIR:config, AGY_STUDIO_USER_DATA:userDataDir})) {
    const old = process.env[k]; process.env[k] = v;
    t.after(() => { if(old === undefined) delete process.env[k]; else process.env[k] = old; });
  }
  const installMod = require("../skills/rudex/scripts/install.js");
  const install = () => installMod.syncPluginToGlobalConfig(root, {
    pluginsBase,userDataDir,homeDir:tmp,skipDetect:true,skipProcessCleanup:true
  });
  install();
  const REPO_ROOT = root;
    const Module = require("module");
    const origLoad = Module._load;
    const i18nPath = path.join(REPO_ROOT, "skills", "rudex", "scripts", "i18n-main.js");
    delete require.cache[require.resolve(i18nPath)];
    Module._load = function (request, parent, isMain) {
      if (request === "os" && parent?.filename === i18nPath) return { ...os, homedir: () => tmp };
      if (request === "electron") {
        return {
          app: { getPath: () => userDataDir, whenReady: () => Promise.resolve(), on: () => {}, isReady: () => true },
          ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {} },
          BrowserWindow: { getAllWindows: () => [] },
          shell: { openExternal:async url=>opened.push(url) },
          dialog: {},
          clipboard: {},
          protocol: { handle: () => {} },
          net: {},
          Notification: class {},
        };
      }
      return origLoad.apply(this, arguments);
    };
    let i18n;
    try {
      i18n = require(i18nPath);
    } finally {
      Module._load = origLoad;
    }
    t.after(() => {
      if (i18n && typeof i18n.stopPluginRemovalWatcher === "function") i18n.stopPluginRemovalWatcher();
    });


  const entry = path.join(plugin,"skills","rudex-codex","scripts","bridge.js");
  const skill = path.join(plugin,"skills","rudex-codex","SKILL.md");
  const servers = () => JSON.parse(fs.readFileSync(path.join(plugin,"mcp_config.json"),"utf8")).mcpServers;
  const {linkEnabled} = require(bridge);
  assert.ok(fs.existsSync(entry));
  assert.ok(fs.existsSync(skill+".disabled"));
  assert.equal(linkEnabled(settings,plugin),false);
  assert.equal(i18n.sanitizeStudioSettings({codexLink:"yes"}).codexLink,false);
  i18n.saveStudioSettings({codexLink:true});
  assert.deepEqual(await i18n.getCodexLinkStatus(),{enabled:true,registered:true,cli:null});
  const receipts = path.join(tmp, ".rudex", "codex", "dialogs");
  fs.mkdirSync(receipts, {recursive:true});
  const receipt = {thread:chat, requestedModel:"gpt-6.3-astra", requestedEffort:"medium",
    observedModel:"gpt-6.3-astra", observedEffort:"medium", verification:"turn_context", updated:Date.now()};
  fs.writeFileSync(path.join(receipts,"last.json"), JSON.stringify({...receipt, dialog:"PRIVATE_SENTINEL"}));
  assert.deepEqual((await i18n.getCodexLinkStatus()).last,receipt);
  const other="eeeeeeee-1234-4123-a123-123456789abc";
  assert.equal(await i18n.openRudexChat(other),false);
  assert.equal(await i18n.openRudexChat("https://example.org"),false);
  fs.writeFileSync(path.join(receipts,chat+".json"), JSON.stringify({thread:other,project:path.join(tmp,"demo"),
    updated:receipt.updated-5,turns:2,taskKey:"PRIVATE_SENTINEL"}));
  assert.deepEqual((await i18n.getCodexLinkStatus()).recent,[{thread:other,folder:"demo",updated:receipt.updated-5,turns:2}]);
  assert.equal(await i18n.openRudexChat(other),true);
  assert.deepEqual(opened,["codex://threads/"+other]);
  assert.equal(linkEnabled(settings,plugin),true);
  i18n.saveStudioSettings({pcControl:{enabled:true}});
  assert.ok(servers().pc);
  assert.ok(servers().codex);
  install();
  assert.equal(linkEnabled(settings,plugin),true);
  const list = () => {
    const p = spawnSync(process.execPath,[entry,"mcp",settings],{encoding:"utf8", windowsHide:true,timeout:6000,
      input:JSON.stringify({jsonrpc:"2.0",method:"tools/list",id:9})+"\n"});
    assert.equal(p.status,0,p.stderr);
    return JSON.parse(p.stdout).result.tools.map(t=>t.name);
  };
  assert.deepEqual(list(),["codex_consult","codex_queue"]);
  i18n.saveStudioSettings({codexLink:false});
  assert.equal(linkEnabled(settings,plugin),false);
  assert.deepEqual(list(),[]);
  assert.ok(servers().pc);
  assert.equal(servers().codex,undefined);
  assert.ok(fs.existsSync(skill+".disabled"));
  assert.equal(fs.readFileSync(globalFile,"utf8"),'{"mcpServers":{"other":{}}}');
});

test("Windows detection falls back from redirected LocalAppData and prefers an explicit install", t => {
  const d = scratch(t);
  const {detectAntigravity} = require("../skills/rudex/scripts/install");
  const env = {USERPROFILE:d, LOCALAPPDATA:path.join(d, "container")};
  const homeInstall = path.join(d,"AppData","Local","Programs","Antigravity","resources");
  const override = path.join(d,"override");
  for (const dir of [homeInstall,override]) {
    fs.mkdirSync(path.join(dir,"app"),{recursive:true});
    fs.writeFileSync(path.join(dir,"app","package.json"), '{"version":"2.42.0"}');
  }
  assert.equal(detectAntigravity({platform:"win32",env}).resourcesDir,homeInstall);
  env.ANTIGRAVITY_RESOURCES_DIR = override;
  assert.equal(detectAntigravity({platform:"win32",env}).resourcesDir,override);
});

test("Dictation guards refusals, version numbers and split list markers across speech passes", () => {
  const match=voice.reconcileVerbatimFinalTranscript;
  const spoken="Один. Проверь ADB и MCP. Два. Не отключай сервер. Три.";
  const joined="Один, проверь ADB и MCP2. Не отключай сервера.";
  assert.equal(match(joined,spoken),spoken);
  assert.equal(match(spoken,joined),spoken);
  assert.equal(match(joined,joined),joined);
  assert.equal(match("Установи MCP2","Установи MCP2."),"Установи MCP2.");
  assert.equal(match("Мой ответ точно нет","Мой ответ точно да."),"Мой ответ точно нет");
  assert.equal(match("Перезапускать сервер сейчас нельзя","Перезапускать сервер сейчас можно."),"Перезапускать сервер сейчас нельзя");
  assert.equal(match("Отключай сервер","Не отключай сервер."),"Не отключай сервер.");
  assert.equal(match("Проверь порт номер 5432","Проверь порт номер 5433."),"Проверь порт номер 5432");
  assert.equal(match("Проверь адрес","Проверь адрес 10.1.1.1"),"Проверь адрес 10.1.1.1");
});

test("Codex failures report coarse categories without logs or automatic retries", async () => {
  for (const [msg,expected] of [
    ["usage_limit_reached","CODEX_USAGE_LIMIT"], ["429 Too Many Requests","CODEX_RATE_LIMIT"],
    ["401 Unauthorized","CODEX_LOGIN_REQUIRED"],["unexpected argument --option","CODEX_CLI_INCOMPATIBLE"],
    ["stream disconnected before completion","CODEX_NETWORK"], ["unknown","CODEX_FAILED"]
  ]) {
    const script = "console.error('PRIVATE_SENTINEL ' + process.argv[1]); process.exitCode = 1";
    await assert.rejects(run(process.execPath, ["-e",script,msg],""), err => {
      assert.equal(err.message.split(":")[0],expected);
      assert.doesNotMatch(err.message,/PRIVATE_SENTINEL/);
      return true;
    });
  }
});

test("v6.7.0 engine audit: Codex bridge resolves quoted PATH and exposes MCP tool annotations", t => {
  const { resolveBin } = require("../skills/rudex-codex/scripts/bridge");
  const d = scratch(t);
  const binDir = path.join(d, "dir with spaces");
  fs.mkdirSync(binDir, { recursive: true });
  const binName = process.platform === "win32" ? "codex.exe" : "codex";
  const binPath = path.join(binDir, binName);
  fs.writeFileSync(binPath, "#!/bin/sh\necho ok\n");
  if (process.platform !== "win32") fs.chmodSync(binPath, 0o755);
  const found = resolveBin({ Path: `"${binDir}"` });
  assert.equal(fs.realpathSync(found), fs.realpathSync(binPath));

  const src = fs.readFileSync(path.join(__dirname, "..", "skills", "rudex-codex", "scripts", "bridge.js"), "utf8");
  assert.match(src, /name:\s*"codex_consult"[\s\S]{0,400}annotations:\s*\{[^}]*readOnlyHint:\s*false[^}]*openWorldHint:\s*true/);
  assert.match(src, /name:\s*"codex_queue"[\s\S]{0,400}annotations:\s*\{[^}]*readOnlyHint:\s*false[^}]*openWorldHint:\s*true/);
});


test("Partner resolves explicit registered workspace and task, rejects missing, stale or crossed routing before execution", async t => {
  const temp = scratch(t), configDir = path.join(temp,"config");
  const a = path.join(temp,"проект A"), b = path.join(temp,"проект B"), outside = path.join(temp,"other");
  for (const dir of [a,b,outside,path.join(configDir,"projects")]) fs.mkdirSync(dir,{recursive:true});
  const projectFile = path.join(configDir,"projects","workspace.json");
  const resources = [a,b].map(folder=>({gitFolder:{folderUri:require("node:url").pathToFileURL(folder).href}}));
  fs.writeFileSync(projectFile,JSON.stringify({projectResources:{resources}}));
  const other = "aaaaaaaa-1234-4123-a123-123456789abc", calls = [];
  const config = {configDir,storage:path.join(temp,"dialogs"),binary:"mock",execute:async (_,args,input,opts)=>{
    const cwd = opts.cwd;
    assert.equal(args[args.indexOf("-C")+1],cwd);
    assert.ok([a,b].includes(cwd));
    assert.ok(input.includes("Gemini owns all edits"));
    calls.push({cwd,args});
    // Exercise the real child process cwd and pipe with an offline JSONL fixture.
    const fixture = "process.stdin.resume();process.stdin.on('end',()=>console.log((" + turn.toString() +
      ")(process.argv[1],process.cwd())));";
    return run(process.execPath, ["-e", fixture, cwd===a?chat:other], input, opts);
  }};
  let ask = createPartner(config);
  const base = {task:"проверка меню",message:"Цель и критерии",newTask:true};
  for (const workspace of [undefined, ".", temp, os.homedir(), outside, path.join(temp,"missing")]) {
    await assert.rejects(ask({...base,workspace}),/WORKSPACE|PROJECT/);
  }
  assert.equal(calls.length,0);
  const first = await ask({...base,workspace:a});
  const second = await ask({...base,workspace:b});
  assert.equal(first.workspace,a);
  assert.equal(first.reply,a);
  assert.equal(second.reply,b);
  assert.equal(second.workspace,b);
  assert.notEqual(first.thread,second.thread);
  assert.notEqual(first.dialog,second.dialog);
  ask = createPartner(config);
  const more = {workspace:a,task:base.task,message:"уточнение",dialog:first.dialog};
  await assert.rejects(ask({...more,workspace:b}),/DIALOG_WORKSPACE_MISMATCH/);
  await assert.rejects(ask({...more,task:"иная задача"}),/DIALOG_TASK_MISMATCH/);
  await assert.rejects(ask({...more,dialog:undefined}),/DIALOG_REQUIRED/);
  await assert.rejects(ask({...more,newTask:true}),/CONFLICTING_DIALOG/);
  assert.equal(calls.length,2);
  const followup = await ask(more);
  assert.equal(followup.contextTurns,2);
  assert.equal(followup.reply,a);
  assert.equal((await ask({...more,workspace:b,dialog:second.dialog})).thread,other);
  assert.deepEqual(calls.map(c=>c.cwd),[a,b,a,b]);
  assert.deepEqual(calls[2].args.slice(-3),["resume",chat,"-"]);
  assert.deepEqual(calls[3].args.slice(-3),["resume",other,"-"]);
  fs.unlinkSync(projectFile);
  await assert.rejects(ask(more),/WORKSPACE_NOT_ALLOWED/);
  assert.equal(calls.length,4);
});

test("Partner verifies only fresh matching turn metadata, rejects rerouting and never forwards private session contents", async t=>{
  const dir=scratch(t), codexHome=path.join(dir,"codex"), storage=path.join(dir,"dialogs");
  const thread="0194540b-4000-7000-a123-123456789abc";
  const stamp=parseInt(thread.replace(/-/g,"").slice(0,12),16);
  const bucket=path.join(codexHome,"sessions",new Date(stamp).toISOString().slice(0,10).replace(/-/g,"/"));
  fs.mkdirSync(bucket,{recursive:true});
  const file=path.join(bucket,"rollout-test-"+thread+".jsonl");
  const now=Date.now();
  function write(model,effort,time=now,cwd=dir) {
    fs.writeFileSync(file,[
      {type:"session_meta",payload:{id:thread}},
      {type:"turn_context",timestamp:new Date(time).toISOString(),payload:{model,effort,turn_id:chat,cwd,private:"PRIVATE_SENTINEL"}}
    ].map(e=>JSON.stringify(e)).join("\n"));
  }
  const opts={project:dir,storage,codexHome,binary:"mock",now:()=>now,execute:async()=>turn(thread,"ok")};
  const ask=createPartner(opts), req={workspace:dir,task:"visual",newTask:true,message:"проверка",effort:"high"};
  const unknown=await ask(req);
  assert.equal(unknown.verification,"unverified");
  assert.equal(unknown.observedModel,null);
  assert.ok(unknown.warnings.includes("MODEL_AND_EFFORT_UNVERIFIED"));
  write("gpt-6.3-astra","high");
  const result=await ask(req);
  assert.equal(result.verification,"turn_context");
  assert.equal(result.observedModel,result.requestedModel);
  assert.equal(result.observedEffort,"high");
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_SENTINEL/);
  const receipt=fs.readFileSync(path.join(storage,"last.json"),"utf8");
  assert.doesNotMatch(receipt,/PRIVATE_SENTINEL|dialog|workspace|проверка/);
  assert.equal((await ask({...req,newTask:undefined,dialog:result.dialog})).verification,"unverified");
  write("wrong-model","high");
  await assert.rejects(ask(req),/SELECTION_MISMATCH/);
  write("gpt-6.3-astra","low");
  await assert.rejects(ask(req),/SELECTION_MISMATCH/);
  write("wrong-model",undefined);
  await assert.rejects(ask(req),/SELECTION_MISMATCH/);
  write(undefined,"low");
  await assert.rejects(ask(req),/SELECTION_MISMATCH/);
  write("gpt-6.3-astra",undefined);
  const partial=await ask(req);
  assert.equal(partial.verification,"unverified");
  assert.equal(partial.observedModel,partial.requestedModel);
  assert.equal(partial.observedEffort,null);
  write("stale","low",now-10000);
  assert.equal((await ask(req)).verification,"unverified");
  write("gpt-6.3-astra","high",now,codexHome);
  await assert.rejects(ask(req),/WORKSPACE_MISMATCH/);
  await assert.rejects(createPartner({...opts,execute:async()=>JSON.stringify({type:"model.rerouted"})})(req),/MODEL_REROUTED/);
});
