import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const engine = require(join(root, "out", "engine.js"));
const protocol = require(join(root, "out", "protocol.js"));

test("engine candidates follow the discovery order", () => {
  const candidates = engine.engineCandidates({
    configured: "selagraph",
    env: { PATH: "/usr/bin:/custom/bin", CARGO_HOME: "/opt/cargo" },
    homedir: "/home/me",
    cwd: "/work/project",
    platform: "linux",
  });
  const paths = candidates.map((entry) => entry.path);
  assert.ok(paths.includes("/usr/bin/selagraph"));
  assert.ok(paths.includes("/custom/bin/selagraph"));
  assert.ok(paths.includes("/opt/cargo/bin/selagraph"));
  assert.ok(paths.includes("/home/me/.cargo/bin/selagraph"));
  assert.ok(paths.includes("/home/me/.local/bin/selagraph"));
  assert.ok(paths.includes("/work/project/target/release/selagraph"));
  assert.ok(paths.includes("/work/project/target/debug/selagraph"));
  const pathEntries = candidates.filter((entry) => entry.origin === "path");
  assert.ok(pathEntries.length >= 2);
  assert.ok(candidates.some((entry) => entry.origin === "cargo"));
  assert.ok(candidates.some((entry) => entry.origin === "local"));
  assert.ok(candidates.some((entry) => entry.origin === "workspace"));
});

test("a custom absolute engine path is used alone", () => {
  const candidates = engine.engineCandidates({
    configured: "/opt/bin/selagraph",
    env: { PATH: "/usr/bin" },
    homedir: "/home/me",
    cwd: "/work",
    platform: "linux",
  });
  assert.deepEqual(candidates, [
    { path: "/opt/bin/selagraph", origin: "configured" },
  ]);
});

test("a tilde engine path expands against the home directory", () => {
  const candidates = engine.engineCandidates({
    configured: "~/bin/selagraph",
    homedir: "/home/me",
    cwd: "/work",
    platform: "linux",
  });
  assert.deepEqual(candidates, [
    { path: "/home/me/bin/selagraph", origin: "configured" },
  ]);
});

test("a custom bare command name searches PATH", () => {
  const candidates = engine.engineCandidates({
    configured: "selagraph-dev",
    env: { PATH: "/usr/local/bin:/usr/bin" },
    homedir: "/home/me",
    cwd: "/work",
    platform: "linux",
  });
  assert.equal(candidates[0].path, "/usr/local/bin/selagraph-dev");
  assert.equal(candidates[0].origin, "configured");
  assert.ok(candidates.some((entry) => entry.path.endsWith("/selagraph-dev")));
});

test("the engine executable name is selagraph.exe on Windows", () => {
  const candidates = engine.engineCandidates({
    configured: "selagraph",
    env: { PATH: "/usr/bin" },
    homedir: "/home/me",
    cwd: "/work",
    platform: "win32",
  });
  assert.ok(candidates.every((entry) => entry.path.endsWith("selagraph.exe")));
});

test("discoverEngine returns the first executable candidate", () => {
  const found = engine.discoverEngine({
    configured: "selagraph",
    env: { PATH: "/usr/bin:/custom/bin" },
    homedir: "/home/me",
    cwd: "/work",
    platform: "linux",
    isExecutable: (candidate) => candidate === "/custom/bin/selagraph",
  });
  assert.deepEqual(found, {
    path: "/custom/bin/selagraph",
    origin: "path",
  });

  const none = engine.discoverEngine({
    configured: "/missing/selagraph",
    homedir: "/home/me",
    cwd: "/work",
    platform: "linux",
    isExecutable: () => false,
  });
  assert.equal(none, undefined);
});

test("isExecutableFile checks the executable bit", () => {
  const directory = mkdtempSync(join(tmpdir(), "selagraph-engine-"));
  try {
    const executable = join(directory, "selagraph");
    writeFileSync(executable, "#!/bin/sh\nexit 0\n");
    chmodSync(executable, 0o755);
    assert.equal(engine.isExecutableFile(executable, "linux"), true);

    const plain = join(directory, "plain");
    writeFileSync(plain, "not executable\n");
    chmodSync(plain, 0o644);
    assert.equal(engine.isExecutableFile(plain, "linux"), false);

    assert.equal(engine.isExecutableFile(join(directory, "missing"), "linux"), false);
    assert.equal(engine.isExecutableFile(directory, "linux"), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("parseEngineVersion reads selagraph --version output", () => {
  assert.equal(engine.parseEngineVersion("selagraph 0.0.19\n"), "0.0.19");
  assert.equal(engine.parseEngineVersion("selagraph-cli 0.0.15"), "0.0.15");
  assert.equal(engine.parseEngineVersion("  selagraph v1.2.3-rc.1\n"), "1.2.3-rc.1");
  assert.equal(engine.parseEngineVersion("0.0.19"), "0.0.19");
  assert.equal(engine.parseEngineVersion(""), undefined);
  assert.equal(engine.parseEngineVersion(undefined), undefined);
  assert.equal(engine.parseEngineVersion("not a version"), undefined);
});

test("compareVersions orders semantic versions", () => {
  assert.equal(engine.compareVersions("0.0.15", "0.0.15"), 0);
  assert.ok(engine.compareVersions("0.0.19", "0.0.15") > 0);
  assert.ok(engine.compareVersions("0.0.15", "0.0.19") < 0);
  assert.ok(engine.compareVersions("0.1.0", "0.0.19") > 0);
  assert.ok(engine.compareVersions("1.0.0", "0.9.9") > 0);
  assert.ok(engine.compareVersions("0.0.15", "0.0.15-rc.1") > 0);
  assert.ok(engine.compareVersions("0.0.15-alpha", "0.0.15-beta") < 0);
  assert.ok(engine.compareVersions("0.0.15-rc.1", "0.0.15-rc.2") < 0);
  assert.equal(engine.compareVersions("0.0.15+build.1", "0.0.15"), 0);
  assert.equal(engine.isVersionAtLeast("0.0.15", "0.0.15"), true);
  assert.equal(engine.isVersionAtLeast("0.0.14", "0.0.15"), false);
  assert.throws(() => engine.compareVersions("nope", "0.0.15"));
});

test("validateEngineVersion reports ok, too-old, unparseable and missing", () => {
  assert.equal(engine.MIN_ENGINE_VERSION, "0.0.15");
  assert.equal(engine.validateEngineVersion(undefined).status, "missing");
  assert.equal(engine.validateEngineVersion("").status, "missing");
  assert.equal(engine.validateEngineVersion("not-a-version").status, "unparseable");
  const old = engine.validateEngineVersion("0.0.14");
  assert.equal(old.status, "too-old");
  assert.match(old.message, /0\.0\.15/);
  assert.equal(engine.validateEngineVersion("0.0.15").status, "ok");
  assert.equal(engine.validateEngineVersion("0.0.19").status, "ok");
  assert.equal(engine.validateEngineVersion("0.1.0").status, "ok");
});

test("probeEngine runs the executable and validates the reported version", async () => {
  const ok = await engine.probeEngine("/opt/selagraph", {
    run: async () => ({ stdout: "selagraph 0.0.19\n" }),
  });
  assert.equal(ok.status, "ok");
  assert.equal(ok.version, "0.0.19");
  assert.equal(ok.executable, "/opt/selagraph");
  assert.match(ok.message, /0\.0\.19/);

  const old = await engine.probeEngine("/opt/selagraph", {
    run: async () => ({ stdout: "selagraph 0.0.14\n" }),
  });
  assert.equal(old.status, "too-old");
  assert.equal(old.version, "0.0.14");

  const garbage = await engine.probeEngine("/opt/selagraph", {
    run: async () => ({ stdout: "hello\n" }),
  });
  assert.equal(garbage.status, "unparseable");

  const missing = await engine.probeEngine("/missing/selagraph", {
    run: async () => {
      throw new Error("ENOENT");
    },
  });
  assert.equal(missing.status, "unavailable");
  assert.match(missing.message, /could not be started/);
});

test("isCommandAvailable reports whether a command runs", async () => {
  assert.equal(
    await engine.isCommandAvailable("cargo", ["--version"], async () => ({
      stdout: "cargo 1.98.0",
    })),
    true,
  );
  assert.equal(
    await engine.isCommandAvailable("cargo", ["--version"], async () => {
      throw new Error("ENOENT");
    }),
    false,
  );
});

test("server capability descriptors cover the capabilities engine 0.0.21 advertises", () => {
  assert.equal(engine.TESTED_ENGINE_VERSION, "0.0.21");
  const baseline = protocol.SERVER_CAPABILITIES.filter((entry) => entry.baseline);
  const optional = protocol.SERVER_CAPABILITIES.filter((entry) => !entry.baseline);
  assert.deepEqual(
    baseline.map((entry) => entry.key),
    [
      "textDocumentSync",
      "documentFormattingProvider",
      "documentRangeFormattingProvider",
      "hoverProvider",
      "definitionProvider",
      "completionProvider",
      "documentSymbolProvider",
      "renameProvider",
      "codeActionProvider",
      "referencesProvider",
      "semanticTokensProvider",
      "inlayHintProvider",
      "documentLinkProvider",
      "workspaceSymbolProvider",
    ],
  );
  assert.deepEqual(optional, []);
  for (const key of [
    "referencesProvider",
    "semanticTokensProvider",
    "inlayHintProvider",
    "documentLinkProvider",
    "workspaceSymbolProvider",
  ]) {
    const entry = protocol.SERVER_CAPABILITIES.find((descriptor) => descriptor.key === key);
    assert.ok(entry, `capability ${key} is described`);
    assert.match(entry.description, /0\.0\.21/);
  }
  for (const entry of protocol.SERVER_CAPABILITIES) {
    assert.ok(entry.label.length > 0);
    assert.ok(entry.description.length > 0);
  }
});

test("capability detection matches the engine 0.0.21 initialize result", () => {
  const published = {
    textDocumentSync: 1,
    documentFormattingProvider: true,
    documentRangeFormattingProvider: true,
    hoverProvider: true,
    definitionProvider: true,
    referencesProvider: true,
    completionProvider: { triggerCharacters: [":", ".", "#"] },
    documentSymbolProvider: true,
    workspaceSymbolProvider: true,
    semanticTokensProvider: {
      legend: {
        tokenTypes: ["namespace", "type", "class", "property", "variable"],
        tokenModifiers: ["declaration", "definition", "readonly"],
      },
      full: true,
    },
    inlayHintProvider: true,
    documentLinkProvider: { resolveProvider: false },
    renameProvider: true,
    codeActionProvider: true,
  };
  const described = protocol.describeServerCapabilities(published);
  assert.ok(described.every((entry) => entry.advertised));
  assert.deepEqual(protocol.advertisedCapabilityLabels(published), [
    "Diagnostics",
    "Formatting",
    "Range formatting",
    "Hover",
    "Definition",
    "Completion",
    "Document symbols",
    "Rename",
    "Code actions",
    "References",
    "Semantic tokens",
    "Inlay hints",
    "Document links",
    "Workspace symbols",
  ]);
  const report = protocol.formatCapabilityReport(published);
  assert.match(report, /Advertised by the connected engine:/);
  assert.match(report, /\[x\] References \(referencesProvider\)/);
  assert.match(report, /\[x\] Semantic tokens \(semanticTokensProvider\)/);
  assert.match(report, /\[x\] Inlay hints \(inlayHintProvider\)/);
  assert.match(report, /\[x\] Document links \(documentLinkProvider\)/);
  assert.match(report, /\[x\] Workspace symbols \(workspaceSymbolProvider\)/);
  assert.ok(!report.includes("Not advertised by this engine"));
});

test("capability detection handles an older engine that omits the new capabilities", () => {
  const older = {
    textDocumentSync: 1,
    documentFormattingProvider: true,
    documentRangeFormattingProvider: true,
    hoverProvider: true,
    definitionProvider: true,
    completionProvider: { triggerCharacters: [":", ".", "#"] },
    documentSymbolProvider: true,
    renameProvider: true,
    codeActionProvider: true,
  };
  const described = protocol.describeServerCapabilities(older);
  const advertised = described
    .filter((entry) => entry.advertised)
    .map((entry) => entry.key);
  assert.ok(!advertised.includes("referencesProvider"));
  assert.ok(!advertised.includes("semanticTokensProvider"));

  assert.equal(protocol.isCapabilityAdvertised({ hoverProvider: false }, "hoverProvider"), false);
  assert.equal(protocol.isCapabilityAdvertised({ hoverProvider: null }, "hoverProvider"), false);
  assert.equal(protocol.isCapabilityAdvertised(undefined, "hoverProvider"), false);
  assert.equal(protocol.isCapabilityAdvertised({ textDocumentSync: 1 }, "textDocumentSync"), true);

  const report = protocol.formatCapabilityReport(older);
  assert.match(report, /Advertised by the connected engine:/);
  assert.match(report, /Not advertised by this engine/);
  assert.match(report, /\[ \] References \(referencesProvider\)/);
  assert.match(report, /\[ \] Inlay hints \(inlayHintProvider\)/);
  assert.match(protocol.formatCapabilityReport(undefined), /not connected/);
});
