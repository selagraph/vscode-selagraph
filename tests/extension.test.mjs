import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), "utf8"));
}

test("manifest contributes the Selagraph language and grammar", () => {
  const manifest = readJson("package.json");
  const language = manifest.contributes.languages.find(
    (entry) => entry.id === "selagraph",
  );
  assert.ok(language, "language id selagraph is contributed");
  assert.deepEqual(language.extensions, [".sel"]);
  assert.ok(existsSync(join(root, language.configuration)));

  const grammar = manifest.contributes.grammars.find(
    (entry) => entry.language === "selagraph",
  );
  assert.ok(grammar, "a grammar for selagraph is contributed");
  assert.equal(grammar.scopeName, "source.selagraph");
  assert.ok(existsSync(join(root, grammar.path)));
  const tm = readJson(grammar.path);
  assert.equal(tm.scopeName, "source.selagraph");
  assert.ok(tm.patterns.length > 10, "the grammar has highlight patterns");
});

test("configuration exposes the configurable engine path", () => {
  const manifest = readJson("package.json");
  const properties = manifest.contributes.configuration.properties;
  assert.equal(properties["selagraph.enginePath"].default, "selagraph");
  assert.equal(properties["selagraph.enginePath"].type, "string");
});

test("language configuration defines comments, brackets and indentation", () => {
  const config = readJson("language-configuration.json");
  assert.equal(config.comments.lineComment, "//");
  assert.deepEqual(config.brackets, [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ]);
  assert.ok(config.indentationRules.increaseIndentPattern);
  assert.ok(config.indentationRules.decreaseIndentPattern);
});

test("protocol helpers configure the engine lsp server", () => {
  const protocol = require(join(root, "out", "protocol.js"));
  assert.deepEqual(protocol.serverArguments(), ["lsp"]);
  assert.equal(protocol.configuredEnginePath(undefined), "selagraph");
  assert.equal(protocol.configuredEnginePath("  "), "selagraph");
  assert.equal(protocol.configuredEnginePath("/opt/bin/selagraph"), "/opt/bin/selagraph");
  assert.equal(protocol.configuredEnginePath(" /opt/bin/selagraph "), "/opt/bin/selagraph");
});

test("the extension compiles and exports activate and deactivate", () => {
  assert.ok(existsSync(join(root, "out", "extension.js")));
  const source = readFileSync(join(root, "out", "extension.js"), "utf8");
  assert.match(source, /exports\.activate/);
  assert.match(source, /exports\.deactivate/);
  assert.match(source, /selagraph\.restartServer/);
});
