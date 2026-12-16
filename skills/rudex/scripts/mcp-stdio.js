"use strict";

// Shared byte-oriented decoder for the three Node bridges. Short messages stay
// in the input chunk. The buffer grows geometrically for fragmented messages.
// Framed bodies have a known length. Never repeatedly copy or scan the already received prefix.
const MAX_BODY = 16 * 1024 * 1024;
const MAX_HEADER = 64 * 1024;
const TOO_LARGE = "Invalid Request: message exceeds 16 MiB limit";
const HEADER_START = /^(?:Content-Length|Content-Type):/i;

function createDecoder(onPayload, onError) {
  let scratch = null;
  let used = 0;
  let inHeader = false;
  let headerSize = 0;
  let length = null;
  let bodyLeft = 0;
  let skip = 0;
  let dropLine = false;
  let ended = false;

  function reset() {
    used = 0;
    if (scratch && scratch.length > MAX_HEADER) scratch = null;
  }

  function append(chunk, start, end) {
    const next = used + end - start;
    if (!scratch || next > scratch.length) {
      const capacity = Math.min(MAX_BODY, Math.max(next, scratch ? scratch.length * 2 : 4096));
      const grown = Buffer.allocUnsafe(capacity);
      if (used) scratch.copy(grown, 0, 0, used);
      scratch = grown;
    }
    chunk.copy(scratch, used, start, end);
    used = next;
  }

  function take(chunk, start, end) {
    if (!used) return chunk.toString("utf8", start, end);
    append(chunk, start, end);
    const value = scratch.toString("utf8", 0, used);
    reset();
    return value;
  }

  function fatal(message) {
    // No reliable boundary after a malformed header. Do not execute its tail.
    ended = true;
    reset();
    onError(message, true, true);
  }

  function line(text, bytes) {
    if (!inHeader && !HEADER_START.test(text)) {
      if (text.trim()) onPayload(text, false);
      return;
    }
    inHeader = true;
    headerSize += bytes;
    if (headerSize > MAX_HEADER) return fatal("Invalid Request: MCP header exceeds 64 KiB limit");
    if (text.endsWith("\r")) text = text.slice(0, -1);
    if (!text) {
      if (!length) return fatal("Invalid Request: missing Content-Length");
      if (length > MAX_BODY) skip = length;
      else bodyLeft = length;
      inHeader = false;
      headerSize = 0;
      length = null;
    } else if (/^Content-Length:/i.test(text)) {
      const match = /^Content-Length:[ \t]*(\d+)[ \t]*$/i.exec(text);
      if (length !== null || !match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) <= 0) {
        return fatal("Invalid Request: invalid Content-Length");
      }
      length = Number(match[1]);
    }
  }

  function push(data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    let pos = 0;
    while (!ended && pos < buf.length) {
      if (skip) {
        const n = Math.min(buf.length - pos, skip);
        skip -= n;
        pos += n;
        if (!skip) onError(TOO_LARGE, true);
        continue;
      }
      if (bodyLeft) {
        const end = Math.min(buf.length, pos + bodyLeft);
        bodyLeft -= end - pos;
        if (bodyLeft) append(buf, pos, end);
        else onPayload(take(buf, pos, end), true);
        pos = end;
        continue;
      }
      const nl = buf.indexOf(10, pos);
      const end = nl === -1 ? buf.length : nl;
      const bytes = used + end - pos;
      if (!dropLine && headerSize + bytes > MAX_HEADER && (inHeader || HEADER_START.test(
        (used ? scratch.toString("latin1", 0, Math.min(used, 16)) : "") + buf.toString("latin1", pos, Math.min(end, pos + 16))
      ))) return fatal("Invalid Request: MCP header exceeds 64 KiB limit");
      if (dropLine || bytes > MAX_BODY) {
        reset();
        dropLine = nl === -1;
        if (!dropLine) onError(TOO_LARGE, false);
      } else {
        if (nl < 0) append(buf, pos, end);
        else line(take(buf, pos, end), bytes + 1);
      }
      pos = end + 1;
    }
  }

  function end() {
    if (ended) return;
    ended = true;
    if (skip || dropLine) onError(TOO_LARGE, Boolean(skip));
    else if (bodyLeft || inHeader) onError("Invalid Request: truncated MCP frame", true);
    else if (used) {
      const tail = scratch.toString("utf8", 0, used);
      if (HEADER_START.test(tail)) onError("Invalid Request: truncated MCP header", true);
      else if (tail.trim()) onPayload(tail, false);
    }
    reset();
  }
  return { push, end };
}

function attachStdio(handle, write, finish) {
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    try { decoder.end(); } catch {}
    finish();
  }
  const decoder = createDecoder((raw, framed) => {
    // A reply retains its own request's framing, even across async tools.
    try {
      const maybePromise = handle(raw, (response) => write(response, framed));
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch((err) => {
          write({ jsonrpc: "2.0", id: null, error: { code: -32603, message: String(err && err.message ? err.message : err) } }, framed);
        });
      }
    } catch (err) {
      write({ jsonrpc: "2.0", id: null, error: { code: -32603, message: String(err && err.message ? err.message : err) } }, framed);
    }
  }, (message, framed, fatal) => {
    write({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }, framed);
    if (fatal) {
      process.stdin.pause();
      process.stdin.removeListener("end", close);
      process.stdin.removeListener("error", close);
      if (!closed) {
        closed = true;
        finish();
      }
    }
  });
  process.stdin.on("data", decoder.push);
  process.stdin.on("end", close);
  process.stdin.on("error", close);
}

module.exports = { createDecoder, attachStdio };
