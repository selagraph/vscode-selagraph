import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), "utf8"));
}

function readText(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

test("manifest contributes the engine bootstrap commands and scripts", () => {
  const manifest = readJson("package.json");
  const commands = new Set(
    manifest.contributes.commands.map((entry) => entry.command),
  );
  for (const command of [
    "selagraph.restartServer",
    "selagraph.locateEngine",
    "selagraph.installEngine",
    "selagraph.engineStatus",
    "selagraph.showCapabilities",
  ]) {
    assert.ok(commands.has(command), `command ${command} is contributed`);
  }
  const enginePath = manifest.contributes.configuration.properties["selagraph.enginePath"];
  assert.equal(enginePath.default, "selagraph");
  assert.match(enginePath.description, /PATH/);
  assert.match(enginePath.description, /cargo/);
  assert.match(enginePath.description, /0\.0\./);
  assert.match(manifest.scripts["test:engine"], /engine-smoke\.mjs/);
  assert.match(manifest.scripts.smoke, /engine-smoke\.mjs/);
  assert.match(manifest.devDependencies["@vscode/vsce"], /\^4\./);
  assert.match(manifest.devDependencies.ovsx, /\^1\.5\./);
  assert.ok(existsSync(join(root, "tests", "engine-smoke.mjs")));
});

test("the release workflow publishes on a version tag with OIDC or tokens", () => {
  const workflow = readText(".github/workflows/release.yml");
  assert.match(workflow, /tags: \["v\*"\]/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /tools\/check-release-tag\.mjs/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /@vscode\/vsce package/);
  assert.match(workflow, /unzip -l/);
  assert.match(workflow, /extension\/out\/protocol\.js/);
  assert.match(workflow, /engine-smoke\.mjs --require/);
  assert.match(workflow, /SELAGRAPH_ENGINE_VERSION: "0\.0\.21"/);
  assert.match(workflow, /selagraph-cli-v\$\{SELAGRAPH_ENGINE_VERSION\}/);
  assert.match(workflow, /selagraph-x86_64-unknown-linux-gnu\.tar\.gz/);
  assert.match(workflow, /@vscode\/vsce publish --oidc/);
  assert.match(workflow, /@vscode\/vsce publish --pat "\$VSCE_PAT"/);
  assert.match(workflow, /ovsx publish --trusted-publishing/);
  assert.match(workflow, /ovsx publish --pat "\$OVSX_PAT"/);
  assert.match(workflow, /VSCE_PAT: \$\{\{ secrets\.VSCE_PAT \}\}/);
  assert.match(workflow, /OVSX_PAT: \$\{\{ secrets\.OVSX_PAT \}\}/);
  assert.match(
    workflow,
    /publish:[\s\S]*?npm ci[\s\S]*?vsce publish/,
    "the publish job installs the pinned vsce/ovsx tooling before publishing",
  );
  assert.ok(!workflow.includes("git push --tags"));
  assert.ok(!workflow.includes("npm version"));
});

test("CI runs tests, packaging and the published-engine smoke test", () => {
  const workflow = readText(".github/workflows/ci.yml");
  assert.match(workflow, /npm test/);
  assert.match(workflow, /@vscode\/vsce package/);
  assert.match(workflow, /engine-smoke\.mjs --require/);
  assert.match(workflow, /SELAGRAPH_ENGINE_VERSION: "0\.0\.21"/);
  assert.match(workflow, /selagraph-cli-v\$\{SELAGRAPH_ENGINE_VERSION\}/);
});

test("the engine smoke test exercises the engine 0.0.21 LSP capabilities end to end", () => {
  const smoke = readText("tests/engine-smoke.mjs");
  for (const method of [
    "textDocument/references",
    "textDocument/semanticTokens/full",
    "textDocument/inlayHint",
    "textDocument/documentLink",
    "workspace/symbol",
  ]) {
    assert.ok(smoke.includes(method), `engine-smoke.mjs requests ${method}`);
  }
  for (const probe of [
    "models/m.lml",
    "model import",
    "Second Scope",
    "includeDeclaration",
    "tokenModifiers",
  ]) {
    assert.ok(smoke.includes(probe), `engine-smoke.mjs asserts ${probe}`);
  }
});

test("README documents the real install channels and the engine bootstrap", () => {
  const readme = readText("README.md");
  assert.match(readme, /code --install-extension selagraph\.selagraph/);
  assert.match(readme, /marketplace\.visualstudio\.com\/items\?itemName=selagraph\.selagraph/);
  assert.match(readme, /open-vsx\.org\/extension\/selagraph\/selagraph/);
  assert.match(readme, /cargo install selagraph-cli/);
  assert.match(readme, /selagraph-cli-v<version>/);
  assert.match(readme, /selagraph\.enginePath/);
  assert.match(readme, /Selagraph: Locate Engine Executable/);
  assert.match(readme, /Selagraph: Install Engine \(cargo install selagraph-cli\)/);
  assert.match(readme, /minimum \*\*0\.0\.15\*\*/);
  assert.match(readme, /0\.0\.21/);
  assert.ok(
    !readme.includes("0.0.19"),
    "stale engine 0.0.19 references are updated",
  );
  assert.match(readme, /textDocument\/references/);
  assert.match(readme, /textDocument\/semanticTokens\/full/);
  assert.match(readme, /textDocument\/inlayHint/);
  assert.match(readme, /textDocument\/documentLink/);
  assert.match(readme, /workspace\/symbol/);
  assert.match(readme, /Owner release checklist/);
  assert.ok(
    !readme.includes("cargo install --path selagraph-cli --git"),
    "the invalid cargo install form is gone",
  );
  for (const capability of [
    "referencesProvider",
    "semanticTokensProvider",
    "inlayHintProvider",
    "documentLinkProvider",
    "workspaceSymbolProvider",
  ]) {
    assert.match(readme, new RegExp(capability));
  }
  assert.match(readme, /selagraph\/selagraph-rs#155/);
  assert.match(readme, /feature-detected/i);
  assert.match(readme, /v<major>\.<minor>\.<patch>/);
  assert.match(readme, /VSCE_PAT/);
  assert.match(readme, /OVSX_PAT/);
  assert.match(readme, /trusted publishing/i);
});

test("CHANGELOG records the release, engine bootstrap and capability changes", () => {
  const changelog = readText("CHANGELOG.md");
  assert.match(changelog, /## Unreleased/);
  assert.match(changelog, /release workflow/i);
  assert.match(changelog, /selagraph\.enginePath/);
  assert.match(changelog, /cargo install selagraph-cli/);
  assert.match(changelog, /0\.0\.21/);
  assert.match(changelog, /textDocument\/references/);
  assert.match(
    changelog,
    /references,\s+semantic tokens,\s+inlay hints,\s+document links and workspace symbols/,
  );
  assert.match(changelog, /## 0\.1\.0/);
});

test("check-release-tag verifies the tag, package version and changelog", () => {
  const script = join(root, "tools", "check-release-tag.mjs");
  const good = spawnSync(process.execPath, [script, "v0.1.0"], {
    encoding: "utf8",
  });
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout.trim(), "0.1.0");

  const mismatch = spawnSync(process.execPath, [script, "v9.9.9"], {
    encoding: "utf8",
  });
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /does not match/);

  const badFormat = spawnSync(process.execPath, [script, "0.1.0"], {
    encoding: "utf8",
  });
  assert.notEqual(badFormat.status, 0);
  assert.match(badFormat.stderr, /release tag must look like/);
});

test("the extension compiles the engine helpers into the package", () => {
  assert.ok(existsSync(join(root, "out", "engine.js")));
  assert.ok(existsSync(join(root, "out", "protocol.js")));
  const source = readText("out/extension.js");
  assert.match(source, /selagraph\.locateEngine/);
  assert.match(source, /selagraph\.installEngine/);
  assert.match(source, /discoverEngine/);
  assert.match(source, /formatCapabilityReport/);
});
