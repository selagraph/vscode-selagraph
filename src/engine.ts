// Engine discovery, version validation and install helpers. This module does
// not import `vscode` so it can be tested with plain Node.

import { execFile } from "node:child_process";
import { accessSync, constants as fsConstants, statSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** The name of the engine executable. */
export const ENGINE_BINARY = "selagraph";

/** The crates.io package that installs the `selagraph` executable. */
export const ENGINE_CRATE = "selagraph-cli";

/** The command that installs the engine from crates.io. */
export const INSTALL_COMMAND = `cargo install ${ENGINE_CRATE}`;

/** Prebuilt, self-contained engine binaries are published on this releases page. */
export const RELEASES_URL = "https://github.com/selagraph/selagraph-rs/releases";

/**
 * The oldest engine the extension supports: the first release with localized
 * LSP diagnostics (`selagraph.locale`, 0.0.13) and `.selm` model files
 * (0.0.15).
 */
export const MIN_ENGINE_VERSION = "0.0.15";

/**
 * The engine release the extension was last verified against: 0.0.21 adds
 * references, semantic tokens, inlay hints, document links and workspace
 * symbols to `selagraph lsp` (selagraph/selagraph-rs#155).
 */
export const TESTED_ENGINE_VERSION = "0.0.21";

export type CandidateOrigin =
  | "configured"
  | "path"
  | "cargo"
  | "workspace"
  | "local";

export interface EngineCandidate {
  /** Absolute path to the candidate executable. */
  path: string;
  /** Where the candidate was found. */
  origin: CandidateOrigin;
}

export interface EngineDiscoveryOptions {
  /** The raw `selagraph.enginePath` setting. */
  configured?: string | null;
  env?: Record<string, string | undefined>;
  homedir?: string;
  cwd?: string;
  platform?: NodeJS.Platform;
  /** Injected executable check for tests. */
  isExecutable?: (candidate: string) => boolean;
}

function executableName(platform: NodeJS.Platform): string {
  return platform === "win32" ? `${ENGINE_BINARY}.exe` : ENGINE_BINARY;
}

function expandHome(value: string, homedir: string): string {
  if (value === "~") {
    return homedir;
  }
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(homedir, value.slice(2));
  }
  return value;
}

function hasPathSeparator(value: string): boolean {
  return value.includes("/") || value.includes("\\");
}

function pathEntries(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform,
): string[] {
  const raw =
    platform === "win32"
      ? env.PATH ?? env.Path ?? env.path ?? ""
      : env.PATH ?? env.Path ?? "";
  const delimiter = platform === "win32" ? ";" : path.delimiter;
  return raw
    .split(delimiter)
    .map((entry) => entry.trim().replace(/^"(.*)"$/, "$1"))
    .filter((entry) => entry.length > 0);
}

/** Whether a path is an existing executable file on the given platform. */
export function isExecutableFile(
  candidate: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  try {
    const stat = statSync(candidate);
    if (!stat.isFile()) {
      return false;
    }
    if (platform !== "win32") {
      accessSync(candidate, fsConstants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * The candidate engine executables in discovery order:
 *
 * 1. an explicitly configured path (or custom command name) in
 *    `selagraph.enginePath` — when it is not the default `selagraph`, no
 *    other candidate is tried;
 * 2. `selagraph` on `PATH`;
 * 3. `$CARGO_HOME/bin/selagraph` (default `~/.cargo/bin/selagraph`);
 * 4. `~/.local/bin/selagraph`;
 * 5. `target/release/selagraph` and `target/debug/selagraph` in the
 *    workspace or an ancestor directory (a local engine checkout build).
 */
export function engineCandidates(
  options: EngineDiscoveryOptions = {},
): EngineCandidate[] {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homedir = options.homedir ?? os.homedir();
  const cwd = options.cwd ?? process.cwd();
  const binary = executableName(platform);

  const candidates: EngineCandidate[] = [];
  const seen = new Set<string>();
  const add = (candidatePath: string, origin: CandidateOrigin): void => {
    const absolute = path.resolve(candidatePath);
    const key = platform === "win32" ? absolute.toLowerCase() : absolute;
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push({ path: absolute, origin });
    }
  };

  const configured = (options.configured ?? "").trim();
  const expanded = configured.length > 0 ? expandHome(configured, homedir) : "";
  const custom =
    expanded.length > 0 &&
    expanded !== ENGINE_BINARY &&
    expanded !== binary;

  if (custom && (hasPathSeparator(expanded) || path.isAbsolute(expanded))) {
    // An explicit path: respect it and do not silently fall back to another
    // engine when it is missing.
    add(expanded, "configured");
    return candidates;
  }

  const searchName = custom ? expanded : binary;
  for (const directory of pathEntries(env, platform)) {
    add(path.join(directory, searchName), custom ? "configured" : "path");
  }

  const cargoHome = env.CARGO_HOME?.trim() || path.join(homedir, ".cargo");
  add(path.join(cargoHome, "bin", searchName), "cargo");
  if (!custom) {
    add(path.join(homedir, ".cargo", "bin", binary), "cargo");
  }
  add(path.join(homedir, ".local", "bin", searchName), "local");

  // Local development builds: `target/release|debug/selagraph` in the
  // workspace folder or one of its ancestors.
  let directory = path.resolve(cwd);
  for (;;) {
    add(path.join(directory, "target", "release", searchName), "workspace");
    add(path.join(directory, "target", "debug", searchName), "workspace");
    const parent = path.dirname(directory);
    if (parent === directory) {
      break;
    }
    directory = parent;
  }

  return candidates;
}

/** The first candidate that exists and is executable. */
export function discoverEngine(
  options: EngineDiscoveryOptions = {},
): EngineCandidate | undefined {
  const platform = options.platform ?? process.platform;
  const isExecutable =
    options.isExecutable ?? ((candidate: string) => isExecutableFile(candidate, platform));
  return engineCandidates(options).find((candidate) => isExecutable(candidate.path));
}

/** Parse the engine version from `selagraph --version` output. */
export function parseEngineVersion(output: string | undefined | null): string | undefined {
  if (!output) {
    return undefined;
  }
  for (const line of output.split(/\r?\n/)) {
    const match =
      /^\s*(?:selagraph(?:-cli)?\s+)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)\s*$/.exec(
        line,
      );
    if (match) {
      return match[1];
    }
  }
  return undefined;
}

interface VersionParts {
  core: [number, number, number];
  prerelease: string[];
}

function versionParts(version: string): VersionParts | undefined {
  const match =
    /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
      version.trim(),
    );
  if (!match) {
    return undefined;
  }
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

/** Semver comparison: negative when `a < b`, zero when equal, positive when `a > b`. */
export function compareVersions(a: string, b: string): number {
  const left = versionParts(a);
  const right = versionParts(b);
  if (!left || !right) {
    throw new Error(`invalid version: ${!left ? a : b}`);
  }
  for (let index = 0; index < 3; index += 1) {
    const difference = left.core[index] - right.core[index];
    if (difference !== 0) {
      return difference;
    }
  }
  if (left.prerelease.length === 0 && right.prerelease.length === 0) {
    return 0;
  }
  if (left.prerelease.length === 0) {
    return 1;
  }
  if (right.prerelease.length === 0) {
    return -1;
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const l = left.prerelease[index];
    const r = right.prerelease[index];
    if (l === undefined) {
      return -1;
    }
    if (r === undefined) {
      return 1;
    }
    const ln = /^\d+$/.test(l);
    const rn = /^\d+$/.test(r);
    if (ln && rn) {
      const difference = Number(l) - Number(r);
      if (difference !== 0) {
        return difference;
      }
    } else if (ln !== rn) {
      return ln ? -1 : 1;
    } else if (l !== r) {
      return l < r ? -1 : 1;
    }
  }
  return 0;
}

/** Whether `version` is at least `minimum`. */
export function isVersionAtLeast(version: string, minimum: string): boolean {
  return compareVersions(version, minimum) >= 0;
}

export interface EngineVersionCheck {
  status: "ok" | "too-old" | "unparseable" | "missing";
  version?: string;
  minimum: string;
  message: string;
}

/** Validate a parsed engine version against the extension's minimum. */
export function validateEngineVersion(
  version: string | undefined | null,
  minimum: string = MIN_ENGINE_VERSION,
): EngineVersionCheck {
  const trimmed = (version ?? "").trim();
  if (trimmed.length === 0) {
    return {
      status: "missing",
      minimum,
      message: "No Selagraph engine version was reported.",
    };
  }
  if (!versionParts(trimmed)) {
    return {
      status: "unparseable",
      version: trimmed,
      minimum,
      message: `Selagraph engine version "${trimmed}" is not a semantic version.`,
    };
  }
  if (!isVersionAtLeast(trimmed, minimum)) {
    return {
      status: "too-old",
      version: trimmed,
      minimum,
      message: `Selagraph engine ${trimmed} is older than the minimum supported version ${minimum}.`,
    };
  }
  return {
    status: "ok",
    version: trimmed,
    minimum,
    message: `Selagraph engine ${trimmed} is supported (minimum ${minimum}).`,
  };
}

export interface EngineRunResult {
  stdout: string;
  stderr?: string;
}

export type EngineRunner = (
  command: string,
  args: string[],
) => Promise<EngineRunResult>;

/** Run a command with a timeout, capturing stdout and stderr. */
export function defaultEngineRunner(
  command: string,
  args: string[],
): Promise<EngineRunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: 5000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(error);
          return;
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

/** Whether a command (for example `cargo`) can be started. */
export async function isCommandAvailable(
  command: string,
  args: string[] = ["--version"],
  run: EngineRunner = defaultEngineRunner,
): Promise<boolean> {
  try {
    await run(command, args);
    return true;
  } catch {
    return false;
  }
}

export type EngineProbeStatus =
  | "ok"
  | "too-old"
  | "unparseable"
  | "unavailable";

export interface EngineProbe {
  executable: string;
  status: EngineProbeStatus;
  version?: string;
  minimum: string;
  message: string;
}

/** Run `<executable> --version` and validate the reported version. */
export async function probeEngine(
  executable: string,
  options: { minimum?: string; run?: EngineRunner } = {},
): Promise<EngineProbe> {
  const minimum = options.minimum ?? MIN_ENGINE_VERSION;
  const run = options.run ?? defaultEngineRunner;
  let raw = "";
  try {
    const result = await run(executable, ["--version"]);
    raw = result.stdout;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      executable,
      status: "unavailable",
      minimum,
      message: `Selagraph engine at ${executable} could not be started: ${detail}`,
    };
  }
  const version = parseEngineVersion(raw);
  if (!version) {
    return {
      executable,
      status: "unparseable",
      minimum,
      message: `Selagraph engine at ${executable} printed no recognisable version: ${
        raw.trim() || "(empty output)"
      }`,
    };
  }
  const check = validateEngineVersion(version, minimum);
  if (check.status !== "ok") {
    return {
      executable,
      status: check.status === "too-old" ? "too-old" : "unparseable",
      version,
      minimum,
      message: check.message,
    };
  }
  return {
    executable,
    status: "ok",
    version,
    minimum,
    message: `Selagraph engine ${version} at ${executable} is supported (minimum ${minimum}).`,
  };
}
