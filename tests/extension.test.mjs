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

function readText(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

test("manifest contributes the Selagraph document and model languages", () => {
  const manifest = readJson("package.json");

  const document = manifest.contributes.languages.find(
    (entry) => entry.id === "selagraph",
  );
  assert.ok(document, "language id selagraph is contributed");
  assert.deepEqual(document.extensions, [".sel"]);
  assert.ok(existsSync(join(root, document.configuration)));

  const model = manifest.contributes.languages.find(
    (entry) => entry.id === "selagraph-model",
  );
  assert.ok(model, "language id selagraph-model is contributed");
  assert.deepEqual(model.extensions, [".selm", ".lml"]);
  assert.ok(existsSync(join(root, model.configuration)));

  assert.ok(manifest.activationEvents.includes("onLanguage:selagraph"));
  assert.ok(manifest.activationEvents.includes("onLanguage:selagraph-model"));
  assert.match(manifest.description, /\.selm/);
});

test("manifest contributes grammars for documents and model files", () => {
  const manifest = readJson("package.json");

  const grammar = manifest.contributes.grammars.find(
    (entry) => entry.language === "selagraph",
  );
  assert.ok(grammar, "a grammar for selagraph is contributed");
  assert.equal(grammar.scopeName, "source.selagraph");
  assert.ok(existsSync(join(root, grammar.path)));
  const tm = readJson(grammar.path);
  assert.equal(tm.scopeName, "source.selagraph");
  assert.deepEqual(tm.fileTypes, ["sel"]);
  assert.ok(tm.patterns.length > 10, "the grammar has highlight patterns");

  const modelGrammar = manifest.contributes.grammars.find(
    (entry) => entry.language === "selagraph-model",
  );
  assert.ok(modelGrammar, "a grammar for selagraph-model is contributed");
  assert.equal(modelGrammar.scopeName, "source.selagraph.model");
  assert.ok(existsSync(join(root, modelGrammar.path)));
  const modelTm = readJson(modelGrammar.path);
  assert.equal(modelTm.scopeName, "source.selagraph.model");
  assert.deepEqual(modelTm.fileTypes, ["selm", "lml"]);
  assert.ok(modelTm.patterns.length > 10, "the model grammar has highlight patterns");
});

test("grammar patterns are valid regular expressions", () => {
  for (const path of [
    "syntaxes/selagraph.tmLanguage.json",
    "syntaxes/selagraph-model.tmLanguage.json",
  ]) {
    const grammar = readJson(path);
    const patterns = [];
    const walk = (value) => {
      if (!value || typeof value !== "object") {
        return;
      }
      for (const [key, entry] of Object.entries(value)) {
        if (
          (key === "match" || key === "begin" || key === "end") &&
          typeof entry === "string"
        ) {
          patterns.push(entry);
        } else {
          walk(entry);
        }
      }
    };
    walk(grammar);
    assert.ok(patterns.length > 10, `${path} has patterns`);
    for (const pattern of patterns) {
      assert.doesNotThrow(() => new RegExp(pattern), `${path}: ${pattern}`);
    }
  }
});

test("configuration exposes the engine path and diagnostic locale", () => {
  const manifest = readJson("package.json");
  const properties = manifest.contributes.configuration.properties;
  assert.equal(properties["selagraph.enginePath"].default, "selagraph");
  assert.equal(properties["selagraph.enginePath"].type, "string");
  assert.equal(properties["selagraph.locale"].default, "");
  assert.equal(properties["selagraph.locale"].type, "string");
  assert.equal(properties["selagraph.locale"].scope, "window");
  assert.match(properties["selagraph.locale"].description, /en/);
  assert.match(properties["selagraph.locale"].description, /ja/);
  assert.match(properties["selagraph.locale"].description, /fr/);
});

test("language configurations define comments, brackets, indentation and folding", () => {
  const config = readJson("language-configuration.json");
  assert.equal(config.comments.lineComment, "//");
  assert.deepEqual(config.brackets, [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ]);
  assert.ok(config.indentationRules.increaseIndentPattern);
  assert.ok(config.indentationRules.decreaseIndentPattern);
  assert.ok(config.folding.markers.start);
  assert.ok(config.folding.markers.end);

  const modelConfig = readJson("language-configuration-model.json");
  assert.equal(modelConfig.comments.lineComment, "//");
  assert.deepEqual(modelConfig.brackets, [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ]);
  assert.ok(modelConfig.indentationRules.increaseIndentPattern);
  assert.ok(modelConfig.indentationRules.decreaseIndentPattern);
  assert.match(modelConfig.folding.markers.start, /\\\{/);
  assert.match(modelConfig.folding.markers.end, /\\\}/);
});

test("manifest contributes snippets for documents and models", () => {
  const manifest = readJson("package.json");
  const languages = new Set();
  for (const contribution of manifest.contributes.snippets) {
    languages.add(contribution.language);
    assert.ok(existsSync(join(root, contribution.path)));
  }
  assert.ok(languages.has("selagraph"));
  assert.ok(languages.has("selagraph-model"));

  const snippets = readJson("snippets/selagraph.json");
  const prefixes = new Set();
  for (const [name, snippet] of Object.entries(snippets)) {
    const list = Array.isArray(snippet.prefix) ? snippet.prefix : [snippet.prefix];
    assert.ok(list.length > 0, `${name} has a prefix`);
    for (const prefix of list) {
      assert.equal(typeof prefix, "string", `${name} prefix is a string`);
      assert.ok(prefix.length > 0, `${name} prefix is not empty`);
      prefixes.add(prefix);
    }
    const body = Array.isArray(snippet.body) ? snippet.body.join("\n") : snippet.body;
    assert.equal(typeof body, "string", `${name} has a body`);
    assert.ok(body.length > 0, `${name} body is not empty`);
    assert.equal(typeof snippet.description, "string", `${name} has a description`);
    assert.ok(snippet.description.length > 0, `${name} description is not empty`);
  }
  for (const required of [
    "use",
    "type",
    "template",
    "view",
    "for",
    "let",
    "assert",
    "profile",
    "class",
    "content",
    "data",
    "security",
    "classification",
  ]) {
    assert.ok(prefixes.has(required), `snippet prefix ${required} exists`);
  }
});

test("protocol helpers configure the engine lsp server", () => {
  const protocol = require(join(root, "out", "protocol.js"));
  assert.deepEqual(protocol.serverArguments(), ["lsp"]);
  assert.equal(protocol.configuredEnginePath(undefined), "selagraph");
  assert.equal(protocol.configuredEnginePath("  "), "selagraph");
  assert.equal(protocol.configuredEnginePath("/opt/bin/selagraph"), "/opt/bin/selagraph");
  assert.equal(protocol.configuredEnginePath(" /opt/bin/selagraph "), "/opt/bin/selagraph");

  assert.equal(protocol.configuredLocale(undefined), undefined);
  assert.equal(protocol.configuredLocale("  "), undefined);
  assert.equal(protocol.configuredLocale(" ja "), "ja");
  assert.equal(protocol.configuredLocale("en-US"), "en-US");
  assert.deepEqual(protocol.initializationOptions(undefined), {});
  assert.deepEqual(protocol.initializationOptions(""), {});
  assert.deepEqual(protocol.initializationOptions(" ja "), { locale: "ja" });
  assert.deepEqual(protocol.initializationOptions("fr"), { locale: "fr" });
  assert.deepEqual(protocol.configurationNotification(undefined), {
    settings: { locale: "" },
  });
  assert.deepEqual(protocol.configurationNotification(" fr "), {
    settings: { locale: "fr" },
  });
  assert.equal(protocol.DID_CHANGE_CONFIGURATION, "workspace/didChangeConfiguration");

  const selector = protocol.documentSelector();
  for (const language of ["selagraph", "selagraph-model"]) {
    for (const scheme of ["file", "untitled"]) {
      assert.ok(
        selector.some(
          (filter) => filter.language === language && filter.scheme === scheme,
        ),
        `document selector includes ${scheme}:${language}`,
      );
    }
  }
});

test("the extension compiles and exports activate and deactivate", () => {
  assert.ok(existsSync(join(root, "out", "extension.js")));
  const source = readText("out/extension.js");
  const protocolSource = readText("out/protocol.js");
  assert.match(source, /exports\.activate/);
  assert.match(source, /exports\.deactivate/);
  assert.match(source, /selagraph\.restartServer/);
  assert.match(source, /DID_CHANGE_CONFIGURATION/);
  assert.match(source, /initializationOptions/);
  assert.match(protocolSource, /selagraph-model/);
  assert.match(protocolSource, /workspace\/didChangeConfiguration/);
  assert.ok(!source.includes("configurationSection"));
});
