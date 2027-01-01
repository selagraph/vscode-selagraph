// Smoke test the extension's engine discovery, version validation and LSP
// capability detection against a published Selagraph engine release.
//
// Usage:
//   node tests/engine-smoke.mjs            # skips when no engine is installed
//   node tests/engine-smoke.mjs --require  # fails when no engine is installed
//   SELAGRAPH_ENGINE=/path/to/selagraph node tests/engine-smoke.mjs --require

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const engineHelpers = require(join(root, "out", "engine.js"));
const protocol = require(join(root, "out", "protocol.js"));

const requireEngine = process.argv.includes("--require");

function skip(message) {
  console.log(`engine smoke skipped: ${message}`);
  process.exit(0);
}

function fail(message) {
  console.error(`engine smoke failed: ${message}`);
  process.exit(1);
}

class LspConnection {
  constructor(child) {
    this.child = child;
    this.buffer = Buffer.alloc(0);
    this.queue = [];
    this.waiters = [];
    this.stderr = "";
    child.stdout.on("data", (chunk) => this.receive(chunk));
    child.stderr.on("data", (chunk) => {
      this.stderr += chunk.toString("utf8");
    });
  }

  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) {
        return;
      }
      const header = this.buffer.subarray(0, headerEnd).toString("ascii");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) {
        return;
      }
      const body = this.buffer.subarray(start, start + length).toString("utf8");
      this.buffer = this.buffer.subarray(start + length);
      let message;
      try {
        message = JSON.parse(body);
      } catch {
        continue;
      }
      this.deliver(message);
    }
  }

  deliver(message) {
    const index = this.waiters.findIndex((waiter) => waiter.predicate(message));
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    } else {
      this.queue.push(message);
    }
  }

  waitFor(predicate, timeoutMs = 10000) {
    const queued = this.queue.findIndex(predicate);
    if (queued >= 0) {
      const [message] = this.queue.splice(queued, 1);
      return Promise.resolve(message);
    }
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, timer: undefined };
      waiter.timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new Error(`timed out waiting for an LSP message; stderr: ${this.stderr}`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  send(message) {
    const body = Buffer.from(JSON.stringify(message), "utf8");
    this.child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
    this.child.stdin.write(body);
  }
}

async function main() {
  const configured = process.env.SELAGRAPH_ENGINE?.trim() || "selagraph";
  const discovered = process.env.SELAGRAPH_ENGINE?.trim()
    ? { path: process.env.SELAGRAPH_ENGINE.trim(), origin: "configured" }
    : engineHelpers.discoverEngine({
        configured,
        env: process.env,
        cwd: process.cwd(),
      });
  if (!discovered) {
    const message = `no selagraph engine found (SELAGRAPH_ENGINE or "${configured}" on PATH)`;
    if (requireEngine) {
      fail(message);
    }
    skip(message);
  }

  const probe = await engineHelpers.probeEngine(discovered.path);
  console.log(`engine: ${probe.message}`);
  if (probe.status !== "ok") {
    fail(probe.message);
  }
  if (
    typeof probe.version !== "string" ||
    engineHelpers.parseEngineVersion(`selagraph ${probe.version}`) !== probe.version
  ) {
    fail(`the discovered engine ${discovered.path} reports an unusable version`);
  }

  const child = spawn(discovered.path, ["lsp"], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  const connection = new LspConnection(child);
  const exited = new Promise((resolve) => child.on("exit", resolve));

  try {
    connection.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        processId: process.pid,
        rootUri: null,
        capabilities: {},
        initializationOptions: {},
      },
    });
    const initialized = await connection.waitFor(
      (message) => message.id === 1 && (message.result !== undefined || message.error !== undefined),
    );
    if (initialized.error) {
      fail(`initialize failed: ${JSON.stringify(initialized.error)}`);
    }
    const capabilities = initialized.result?.capabilities;
    if (!capabilities || typeof capabilities !== "object") {
      fail("the engine's initialize result has no capabilities object");
    }

    const described = protocol.describeServerCapabilities(capabilities);
    const missingBaseline = described.filter((entry) => entry.baseline && !entry.advertised);
    if (missingBaseline.length > 0) {
      fail(
        `the engine does not advertise baseline capabilities: ${missingBaseline
          .map((entry) => entry.key)
          .join(", ")}`,
      );
    }
    for (const entry of described) {
      const actual = protocol.isCapabilityAdvertised(capabilities, entry.key);
      if (entry.advertised !== actual) {
        fail(`capability ${entry.key} was reported inconsistently`);
      }
    }
    const report = protocol.formatCapabilityReport(capabilities);
    if (!report.includes("Advertised by the connected engine:")) {
      fail("the capability report has no advertised section");
    }

    connection.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    connection.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: {
          uri: "file:///selagraph-smoke.sel",
          languageId: "selagraph",
          version: 1,
          text: "~~ Scope\ntype: demo.section\n\nA smoke-test document.\n",
        },
      },
    });
    connection.send({ jsonrpc: "2.0", id: 2, method: "shutdown", params: null });
    const shutdown = await connection.waitFor((message) => message.id === 2);
    if (shutdown.error) {
      fail(`shutdown failed: ${JSON.stringify(shutdown.error)}`);
    }
    connection.send({ jsonrpc: "2.0", method: "exit" });
    const code = await Promise.race([
      exited,
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 5000)),
    ]);
    if (code !== 0) {
      fail(`the engine exited with ${code}; stderr: ${connection.stderr}`);
    }

    const advertised = protocol.advertisedCapabilityLabels(capabilities);
    console.log(
      `engine smoke OK: selagraph ${probe.version}; advertised capabilities: ${advertised.join(", ")}`,
    );
    const optional = described.filter((entry) => !entry.baseline && entry.advertised);
    if (optional.length > 0) {
      console.log(
        `optional capabilities advertised by this engine: ${optional
          .map((entry) => entry.key)
          .join(", ")}`,
      );
    }
  } finally {
    if (child.exitCode === null) {
      child.kill();
    }
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.stack ?? error.message : String(error));
});
