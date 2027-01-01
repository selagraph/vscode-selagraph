// Smoke test the extension's engine discovery, version validation, LSP
// capability detection and the engine 0.0.21 LSP capabilities (references,
// semantic tokens, inlay hints, document links and workspace symbols) end to
// end against a published Selagraph engine release.
//
// The test creates a temporary workspace with a model file and a document,
// starts `selagraph lsp` on it and asserts the responses of each new
// capability: references across the document and workspace, decoded semantic
// tokens, inlay hints from the model class, document links for `use ... from`
// and `include`, and workspace symbols from open and on-disk documents.
//
// Usage:
//   node tests/engine-smoke.mjs            # skips when no engine is installed
//   node tests/engine-smoke.mjs --require  # fails when no engine is installed
//   SELAGRAPH_ENGINE=/path/to/selagraph node tests/engine-smoke.mjs --require

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const engineHelpers = require(join(root, "out", "engine.js"));
const protocol = require(join(root, "out", "protocol.js"));

const requireEngine = process.argv.includes("--require");

const MODEL_SOURCE = `lml "1.0"

models M {
  class Sample {
    attribute mass, String { cardinality 1 }
    attribute moisture, String
  }
}
`;

// Line numbers are asserted below, so keep the layout stable:
//   0  use m from "models/m.lml"
//   1  include "parts/extra.sel"
//   3  // a note
//   4  ~~ Scope
//   5  type: m.sample
//   6  id: scope
//   8  mass: 2.5 µg
//   9  moisture: 0.1
//  11  The mass is #scope and [[anchor]].
const DOCUMENT_SOURCE = [
  'use m from "models/m.lml"',
  'include "parts/extra.sel"',
  "",
  "// a note",
  "~~ Scope",
  "type: m.sample",
  "id: scope",
  "",
  "mass: 2.5 µg",
  "moisture: 0.1",
  "",
  "The mass is #scope and [[anchor]].",
  "",
].join("\n");

function skip(message) {
  console.log(`engine smoke skipped: ${message}`);
  process.exit(0);
}

function fail(message) {
  console.error(`engine smoke failed: ${message}`);
  process.exit(1);
}

/** Write the temporary workspace the LSP requests run against. */
function createWorkspace() {
  const directory = mkdtempSync(join(tmpdir(), "selagraph-smoke-"));
  mkdirSync(join(directory, "models"), { recursive: true });
  mkdirSync(join(directory, "parts"), { recursive: true });
  mkdirSync(join(directory, "nested"), { recursive: true });
  writeFileSync(join(directory, "models", "m.lml"), MODEL_SOURCE);
  writeFileSync(join(directory, "doc.sel"), DOCUMENT_SOURCE);
  writeFileSync(
    join(directory, "parts", "extra.sel"),
    "~~ Extra\n\nBody.\n",
  );
  // A second workspace document referring to the identifier declared in
  // doc.sel, so references cross documents.
  writeFileSync(join(directory, "other.sel"), "~~ Other\n\nSee #scope.\n");
  // A nested document for the workspace symbol search over the root.
  writeFileSync(
    join(directory, "nested", "second.sel"),
    "~~ Second Scope\n\nBody.\n",
  );
  return {
    directory,
    docPath: join(directory, "doc.sel"),
    docUri: pathToFileURL(join(directory, "doc.sel")).href,
    otherUri: pathToFileURL(join(directory, "other.sel")).href,
    secondUri: pathToFileURL(join(directory, "nested", "second.sel")).href,
    rootUri: pathToFileURL(directory).href,
  };
}

/** Decode the LSP semantic-token data array into tuples. */
function decodeSemanticTokens(data) {
  const tokens = [];
  let line = 0;
  let start = 0;
  for (let index = 0; index < data.length; index += 5) {
    const deltaLine = data[index];
    const deltaStart = data[index + 1];
    const length = data[index + 2];
    const tokenType = data[index + 3];
    const modifiers = data[index + 4];
    if (deltaLine === 0) {
      start += deltaStart;
    } else {
      line += deltaLine;
      start = deltaStart;
    }
    tokens.push({ line, start, length, tokenType, modifiers });
  }
  return tokens;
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

  async request(id, method, params) {
    this.send({ jsonrpc: "2.0", id, method, params });
    const response = await this.waitFor(
      (message) => message.id === id && (message.result !== undefined || message.error !== undefined),
    );
    if (response.error) {
      throw new Error(`${method} failed: ${JSON.stringify(response.error)}`);
    }
    return response.result;
  }
}

/** Exercise the engine 0.0.21 LSP capabilities end to end. */
async function exerciseCapabilities(connection, capabilities, workspace) {
  const semanticCapability = capabilities.semanticTokensProvider;
  assert.ok(
    semanticCapability && typeof semanticCapability === "object",
    "semanticTokensProvider is advertised",
  );
  assert.equal(semanticCapability.full, true, "semantic tokens full is supported");
  const legend = semanticCapability.legend;
  assert.ok(legend && Array.isArray(legend.tokenTypes), "semantic tokens legend has tokenTypes");
  assert.ok(Array.isArray(legend.tokenModifiers), "semantic tokens legend has tokenModifiers");
  for (const tokenType of [
    "namespace",
    "type",
    "class",
    "property",
    "variable",
    "keyword",
    "string",
    "number",
    "comment",
  ]) {
    assert.ok(
      legend.tokenTypes.includes(tokenType),
      `the semantic token legend has the ${tokenType} token type`,
    );
  }

  // --- textDocument/references -------------------------------------------
  const document = { uri: workspace.docUri };
  const references = await connection.request(10, "textDocument/references", {
    textDocument: document,
    position: { line: 6, character: 5 },
    context: { includeDeclaration: true },
  });
  assert.ok(Array.isArray(references), "textDocument/references returns an array");
  assert.ok(
    references.some(
      (location) => location.uri === workspace.docUri && location.range.start.line === 6,
    ),
    "references include the id: scope declaration in doc.sel",
  );
  assert.ok(
    references.some(
      (location) => location.uri === workspace.docUri && location.range.start.line === 11,
    ),
    "references include the #scope reference in doc.sel",
  );
  assert.ok(
    references.some(
      (location) => location.uri === workspace.otherUri && location.range.start.line === 2,
    ),
    "references cross documents and find #scope in other.sel",
  );
  const referencesWithoutDeclaration = await connection.request(
    11,
    "textDocument/references",
    {
      textDocument: document,
      position: { line: 6, character: 5 },
      context: { includeDeclaration: false },
    },
  );
  assert.ok(
    Array.isArray(referencesWithoutDeclaration),
    "textDocument/references without declarations returns an array",
  );
  assert.ok(
    !referencesWithoutDeclaration.some(
      (location) => location.uri === workspace.docUri && location.range.start.line === 6,
    ),
    "includeDeclaration: false omits the declaration",
  );
  assert.ok(
    referencesWithoutDeclaration.length >= 2,
    "references without the declaration still return the document and workspace references",
  );

  // --- textDocument/semanticTokens/full ----------------------------------
  const semantic = await connection.request(12, "textDocument/semanticTokens/full", {
    textDocument: document,
  });
  assert.ok(semantic && Array.isArray(semantic.data), "semantic tokens return a data array");
  const semanticData = semantic.data;
  assert.ok(semanticData.length > 0, "semantic tokens are not empty");
  assert.equal(semanticData.length % 5, 0, "semantic token data is groups of five integers");
  assert.ok(
    semanticData.every((value) => Number.isInteger(value) && value >= 0),
    "semantic token data are unsigned integers",
  );
  const tokenType = (name) => legend.tokenTypes.indexOf(name);
  const modifierMask = (name) => 1 << legend.tokenModifiers.indexOf(name);
  const tokens = decodeSemanticTokens(semanticData);
  const hasToken = (line, start, length, typeName, modifierName) =>
    tokens.some(
      (token) =>
        token.line === line &&
        token.start === start &&
        token.length === length &&
        token.tokenType === tokenType(typeName) &&
        (modifierName === undefined ||
          (token.modifiers & modifierMask(modifierName)) !== 0),
    );
  assert.ok(hasToken(0, 4, 1, "namespace"), "the imported module m is a namespace token");
  assert.ok(
    tokens.some((token) => token.line === 0 && token.tokenType === tokenType("string")),
    "the model import path is a string token",
  );
  assert.ok(
    tokens.some((token) => token.line === 3 && token.tokenType === tokenType("comment")),
    "the // line is a comment token",
  );
  assert.ok(hasToken(4, 0, 2, "keyword"), "the heading tildes are a keyword token");
  assert.ok(hasToken(4, 3, 5, "class"), "the heading title is a class token");
  assert.ok(hasToken(5, 0, 4, "keyword"), "the type: key is a keyword token");
  assert.ok(hasToken(5, 6, 1, "namespace"), "the type value namespace m is a namespace token");
  assert.ok(hasToken(5, 8, 6, "type"), "the type value sample is a type token");
  assert.ok(
    hasToken(6, 4, 5, "variable", "declaration"),
    "the id: scope declaration is a variable token with the declaration modifier",
  );
  assert.ok(hasToken(8, 0, 4, "property"), "the mass slot key is a property token");
  assert.ok(hasToken(8, 6, 3, "number"), "2.5 is a number token");
  assert.ok(
    hasToken(11, 12, 6, "variable", "readonly"),
    "the #scope prose reference is a readonly variable token",
  );

  // --- textDocument/inlayHint --------------------------------------------
  const inlayHints = await connection.request(13, "textDocument/inlayHint", {
    textDocument: document,
    range: {
      start: { line: 0, character: 0 },
      end: { line: 13, character: 0 },
    },
  });
  assert.ok(Array.isArray(inlayHints), "textDocument/inlayHint returns an array");
  assert.ok(
    inlayHints.some((hint) => hint.position.line === 5 && hint.label === "class Sample"),
    "the type: declaration carries the class Sample inlay hint",
  );
  assert.ok(
    inlayHints.some((hint) => hint.position.line === 8 && hint.label === ": String"),
    "the mass slot carries its declared type : String",
  );
  assert.ok(
    inlayHints.some((hint) => hint.position.line === 9 && hint.label === ": String"),
    "the moisture slot carries its declared type : String",
  );

  // --- textDocument/documentLink -----------------------------------------
  const links = await connection.request(14, "textDocument/documentLink", {
    textDocument: document,
  });
  assert.ok(Array.isArray(links), "textDocument/documentLink returns an array");
  assert.equal(links.length, 2, "the document has the model import and the include link");
  const modelLink = links.find((link) => String(link.target).endsWith("/models/m.lml"));
  assert.ok(modelLink, "the use ... from model import has a document link to models/m.lml");
  assert.equal(modelLink.tooltip, "Model import `m`");
  assert.deepEqual(modelLink.range, {
    start: { line: 0, character: 12 },
    end: { line: 0, character: 24 },
  });
  const includeLink = links.find((link) => String(link.target).endsWith("/parts/extra.sel"));
  assert.ok(includeLink, "the include statement has a document link to parts/extra.sel");
  assert.equal(includeLink.tooltip, "Include `parts/extra.sel`");

  // --- workspace/symbol --------------------------------------------------
  const symbols = await connection.request(15, "workspace/symbol", { query: "scope" });
  assert.ok(Array.isArray(symbols), "workspace/symbol returns an array");
  const symbolNames = symbols.map((symbol) => symbol.name);
  assert.ok(symbolNames.includes("Scope"), "workspace symbols find the open document's Scope");
  assert.ok(
    symbolNames.includes("Second Scope"),
    "workspace symbols find the on-disk nested document's Second Scope",
  );
  assert.ok(
    symbols.some(
      (symbol) => symbol.name === "Second Scope" && symbol.location.uri === workspace.secondUri,
    ),
    "the Second Scope symbol points at nested/second.sel",
  );
  const filtered = await connection.request(16, "workspace/symbol", { query: "second" });
  assert.ok(Array.isArray(filtered), "workspace/symbol with a filter returns an array");
  assert.ok(filtered.length >= 1, "the filtered workspace symbol search returns a match");
  assert.ok(
    filtered.every((symbol) => symbol.name.toLowerCase().includes("second")),
    "workspace/symbol filters names by the query (case-insensitive)",
  );

  const labels = {
    references: references.length,
    semanticTokens: tokens.length,
    inlayHints: inlayHints.length,
    documentLinks: links.length,
    workspaceSymbols: symbols.length,
  };
  console.log(
    `engine LSP capability e2e OK: references=${labels.references}, semantic-token-tokens=${labels.semanticTokens}, inlay-hints=${labels.inlayHints}, document-links=${labels.documentLinks}, workspace-symbols=${labels.workspaceSymbols}`,
  );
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

  const workspace = createWorkspace();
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
        rootUri: workspace.rootUri,
        rootPath: workspace.directory,
        workspaceFolders: [{ uri: workspace.rootUri, name: "selagraph-smoke" }],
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
        `the engine does not advertise the capabilities the current release provides: ${missingBaseline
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
          uri: workspace.docUri,
          languageId: "selagraph",
          version: 1,
          text: DOCUMENT_SOURCE,
        },
      },
    });

    await exerciseCapabilities(connection, capabilities, workspace);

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
  } finally {
    if (child.exitCode === null) {
      child.kill();
    }
    rmSync(workspace.directory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.stack ?? error.message : String(error));
});
