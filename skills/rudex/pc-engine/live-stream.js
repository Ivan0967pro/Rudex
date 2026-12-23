"use strict";

// Optional host-side adapter for planners that expose text deltas. Only
// complete JSON lines can enter the queue. A stream is one attempt on one
// window. The caller supplies its normal authorized MCP client and policy.
const fail = code => { throw Error(code); };
const MAX = 32768;

function createLiveStream({hwnd, callTool, approve, signal}) {
  if (!Number.isSafeInteger(hwnd) || hwnd <= 0 ||
      typeof callTool !== "function" || typeof approve !== "function") fail("INVALID_BINDING");
  const buffer = new Uint16Array(MAX), received = new Uint8Array(MAX);
  let edge = 0, end = 0, line = "", sequence = 0, committed = 0, closed = false, fault;
  let queue = Promise.resolve();
  const receipts = [];
  function check() {
    if (fault) throw fault;
    if (signal?.aborted) fail("CANCELLED");
  }
  function stop(err) {
    if (!fault) fault = err instanceof Error ? err : Error("STREAM_FAILED");
    closed = true;
  }
  function accept(raw) {
    if (!raw.trim()) return;
    let cmd;
    try { cmd = JSON.parse(raw); } catch { fail("INVALID_LINE"); }
    if (!cmd || Object.keys(cmd).sort().join() !== "before,button,expect,seq" ||
        cmd.seq !== sequence + 1 || sequence >= 32 || sequence - committed >= 8 ||
        [cmd.before,cmd.button,cmd.expect].some(x => typeof x !== "string" ||
          !x.trim() || x !== x.trim() || x.length > 240 || /[\x00-\x1f]/.test(x)) ||
        cmd.before.toLowerCase() === cmd.expect.toLowerCase()) fail("INVALID_STEP");
    sequence++;
    Object.freeze(cmd);
    queue = queue.then(async () => {
      check();
      if (await approve(cmd, hwnd, signal) !== true) fail("DENIED");
      check();
      const request = {hwnd, background:true, after:"live", live_expect:cmd.expect,
        actions:[{op:"click_exact",name:cmd.button,before:cmd.before}]};
      const response = await callTool("desktop_run", request, signal);
      // Transport failures and timeouts are ambiguous. Never retry a click.
      if (response?.isError) fail("TOOL_FAILED");
      let result = response;
      if (Array.isArray(response?.content)) {
        try { result = JSON.parse(response.content[0].text); } catch { fail("INVALID_RECEIPT"); }
      }
      if (result?.ok !== true || result.live_status !== "matched" ||
          result.after_hwnd !== hwnd || result.steps_completed !== 1) fail("UNCONFIRMED");
      receipts.push({seq:cmd.seq, ms:result.elapsed_ms});
      committed++;
    }).catch(stop);
  }
  return {
    // Absolute UTF-16 offsets in this attempt. Gaps block dispatch. A replay
    // of identical text is harmless; conflicting data aborts queued work.
    push(offset, text) {
      try {
        check();
        if (closed) fail("CLOSED");
        if (!Number.isInteger(offset) || offset < 0 || typeof text !== "string" ||
            offset + text.length > MAX) fail("INVALID_DELTA");
        for (let i=0; i<text.length; i++) {
          const at = offset+i, unit = text.charCodeAt(i);
          if (received[at] && buffer[at] !== unit) fail("DIVERGED");
          received[at]=1; buffer[at]=unit;
        }
        end = Math.max(end, offset+text.length);
        while (edge < end && received[edge]) {
          const c = String.fromCharCode(buffer[edge++]);
          if (c === "\n") { accept(line); line=""; }
          else if ((line+=c).length > 4096) fail("LINE_TOO_LONG");
        }
      } catch (e) { stop(e); throw e; }
    },
    cancel() { stop(Error("CANCELLED")); },
    get completed() { return committed; },
    async finish() {
      closed = true;
      if (edge !== end || line.trim()) stop(Error("INCOMPLETE_STREAM"));
      await queue;
      check();
      return receipts.slice();
    }
  };
}
module.exports = { createLiveStream };
