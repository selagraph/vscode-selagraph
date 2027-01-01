import * as vscode from "vscode";
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";

import {
  EngineProbe,
  INSTALL_COMMAND,
  MIN_ENGINE_VERSION,
  RELEASES_URL,
  TESTED_ENGINE_VERSION,
  discoverEngine,
  isCommandAvailable,
  probeEngine,
} from "./engine";
import {
  DID_CHANGE_CONFIGURATION,
  configurationNotification,
  configuredEnginePath,
  configuredLocale,
  documentSelector,
  formatCapabilityReport,
  initializationOptions,
  serverArguments,
} from "./protocol";

let client: LanguageClient | undefined;
let traceChannel: vscode.OutputChannel | undefined;
let logChannel: vscode.OutputChannel | undefined;
let statusBar: vscode.StatusBarItem | undefined;
let activeProbe: EngineProbe | undefined;
let serverCapabilities: Record<string, unknown> | undefined;
let generation = 0;

function engineSetting(): string {
  return (
    vscode.workspace.getConfiguration("selagraph").get<string>("enginePath") ?? ""
  );
}

function localeSetting(): string | undefined {
  return configuredLocale(
    vscode.workspace.getConfiguration("selagraph").get<string>("locale"),
  );
}

function log(line: string): void {
  logChannel?.appendLine(line);
}

function setStatusBar(text: string, tooltip: string): void {
  if (!statusBar) {
    return;
  }
  statusBar.text = text;
  statusBar.tooltip = tooltip;
  statusBar.show();
}

function createClient(executable: string): LanguageClient {
  const serverOptions: ServerOptions = {
    command: executable,
    args: serverArguments(),
    transport: TransportKind.stdio,
  };

  traceChannel ??= vscode.window.createOutputChannel("Selagraph LSP Trace");

  const clientOptions: LanguageClientOptions = {
    documentSelector: documentSelector(),
    initializationOptions: initializationOptions(localeSetting()),
    outputChannelName: "Selagraph Language Server",
    traceOutputChannel: traceChannel,
  };

  return new LanguageClient(
    "selagraph",
    "Selagraph Language Server",
    serverOptions,
    clientOptions,
  );
}

async function stopClient(): Promise<void> {
  const current = client;
  client = undefined;
  serverCapabilities = undefined;
  if (current) {
    try {
      await current.stop();
    } catch {
      // The client may already have exited; there is nothing left to stop.
    }
  }
}

async function handleEngineAction(choice: string | undefined): Promise<void> {
  switch (choice) {
    case "Install Engine":
      await vscode.commands.executeCommand("selagraph.installEngine");
      break;
    case "Locate Engine":
      await vscode.commands.executeCommand("selagraph.locateEngine");
      break;
    case "Restart Server":
      await vscode.commands.executeCommand("selagraph.restartServer");
      break;
    case "Open Releases":
      await vscode.env.openExternal(vscode.Uri.parse(RELEASES_URL));
      break;
    case "Open Settings":
      await vscode.commands.executeCommand(
        "workbench.action.openSettings",
        "selagraph.enginePath",
      );
      break;
    default:
      break;
  }
}

async function promptEngineMissing(): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    `Selagraph engine not found. Install it with "${INSTALL_COMMAND}", download a prebuilt binary from the Selagraph releases page, or locate an existing executable.`,
    "Install Engine",
    "Locate Engine",
    "Open Releases",
    "Open Settings",
  );
  await handleEngineAction(choice);
}

async function promptEngineProblem(
  message: string,
  severity: "warning" | "error",
): Promise<void> {
  const choice =
    severity === "error"
      ? await vscode.window.showErrorMessage(
          message,
          "Install Engine",
          "Locate Engine",
          "Open Settings",
        )
      : await vscode.window.showWarningMessage(
          message,
          "Install Engine",
          "Locate Engine",
          "Open Settings",
        );
  await handleEngineAction(choice);
}

/**
 * Discover the engine, validate its version, and start the language client
 * against the resolved executable. A newer restart supersedes an older one.
 */
async function restartClient(options: { prompt: boolean }): Promise<void> {
  const currentGeneration = ++generation;
  await stopClient();
  if (currentGeneration !== generation) {
    return;
  }

  const configured = engineSetting();
  log(
    `Selagraph engine: configured enginePath "${configuredEnginePath(configured)}"`,
  );
  const workspaceFolder =
    vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
  const discovered = discoverEngine({
    configured,
    env: process.env,
    cwd: workspaceFolder,
  });
  if (currentGeneration !== generation) {
    return;
  }

  if (!discovered) {
    activeProbe = undefined;
    setStatusBar(
      "$(warning) Selagraph engine",
      `Selagraph engine not found for enginePath "${configuredEnginePath(configured)}". Click for status.`,
    );
    log(
      `Selagraph engine not found. Install it with \`${INSTALL_COMMAND}\`, download a prebuilt binary from ${RELEASES_URL}, or locate it with the "Selagraph: Locate Engine Executable" command.`,
    );
    if (options.prompt) {
      void promptEngineMissing();
    }
    return;
  }

  const probe = await probeEngine(discovered.path);
  if (currentGeneration !== generation) {
    return;
  }
  activeProbe = probe;
  log(`Selagraph engine discovery: ${discovered.origin} -> ${discovered.path}`);
  log(probe.message);

  if (probe.status === "unavailable" || probe.status === "unparseable") {
    setStatusBar("$(error) Selagraph engine", `${probe.message} Click for status.`);
    if (options.prompt) {
      void promptEngineProblem(probe.message, "error");
    }
    return;
  }

  if (probe.status === "too-old") {
    setStatusBar(
      `$(warning) Selagraph ${probe.version ?? "engine"}`,
      `${probe.message} Click for status.`,
    );
    log(
      `Warning: ${probe.message} The language server starts, but features newer than the engine may not work.`,
    );
    if (options.prompt) {
      void promptEngineProblem(probe.message, "warning");
    }
  }

  const started = createClient(discovered.path);
  client = started;
  try {
    await started.start();
    if (currentGeneration !== generation) {
      await started.stop().catch(() => undefined);
      return;
    }
    serverCapabilities = started.initializeResult?.capabilities as
      | Record<string, unknown>
      | undefined;
    if (probe.status === "ok") {
      setStatusBar(
        `$(check) Selagraph ${probe.version ?? "engine"}`,
        `${probe.message} Click for engine status.`,
      );
    }
    log(formatCapabilityReport(serverCapabilities));
  } catch (error) {
    if (client === started) {
      client = undefined;
    }
    serverCapabilities = undefined;
    const message = error instanceof Error ? error.message : String(error);
    setStatusBar(
      "$(error) Selagraph engine",
      "Selagraph language server failed to start. Click for status.",
    );
    log(
      `Selagraph language server could not start (enginePath: ${discovered.path}): ${message}`,
    );
    if (options.prompt) {
      void promptEngineProblem(
        `Selagraph language server could not start (enginePath: ${discovered.path}): ${message}`,
        "error",
      );
    }
  }
}

async function forwardLocale(): Promise<void> {
  const current = client;
  if (!current || !current.isRunning()) {
    return;
  }
  try {
    await current.sendNotification(
      DID_CHANGE_CONFIGURATION,
      configurationNotification(localeSetting()),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`Selagraph locale setting could not be sent to the language server: ${message}`);
    void vscode.window.showErrorMessage(
      `Selagraph locale setting could not be sent to the language server: ${message}`,
    );
  }
}

async function locateEngine(): Promise<void> {
  const selection = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: "Use Selagraph Engine",
    title: "Locate the Selagraph engine executable",
    filters: process.platform === "win32" ? { Executables: ["exe"] } : undefined,
  });
  const selected = selection?.[0]?.fsPath;
  if (!selected) {
    return;
  }
  const probe = await probeEngine(selected);
  log(`Selagraph engine selection: ${selected} - ${probe.message}`);
  if (probe.status === "unavailable" || probe.status === "unparseable") {
    void promptEngineProblem(probe.message, "error");
    return;
  }
  const current = vscode.workspace
    .getConfiguration("selagraph")
    .get<string>("enginePath");
  if (current === selected) {
    await restartClient({ prompt: false });
    return;
  }
  await vscode.workspace
    .getConfiguration("selagraph")
    .update("enginePath", selected, vscode.ConfigurationTarget.Global);
  // The configuration change listener restarts the client with the new path;
  // a missing/too-old executable is reported by that restart.
}

async function installEngine(): Promise<void> {
  const cargoAvailable = await isCommandAvailable("cargo", ["--version"]);
  if (!cargoAvailable) {
    const choice = await vscode.window.showErrorMessage(
      'cargo was not found on PATH. Install the Rust toolchain, or download a prebuilt Selagraph engine binary from the releases page and locate it.',
      "Open Releases",
      "Locate Engine",
    );
    await handleEngineAction(choice);
    return;
  }
  const terminal = vscode.window.createTerminal({
    name: "Selagraph Engine Install",
  });
  terminal.show();
  terminal.sendText(INSTALL_COMMAND, true);
  log(`Started "${INSTALL_COMMAND}" in the terminal.`);
  const choice = await vscode.window.showInformationMessage(
    `Running "${INSTALL_COMMAND}" in the terminal. When it finishes, choose Locate Engine to point selagraph.enginePath at the installed executable (usually in the cargo bin directory), or restart the server.`,
    "Locate Engine",
    "Restart Server",
  );
  await handleEngineAction(choice);
}

function engineStatusReport(): string {
  const lines: string[] = [];
  lines.push("Selagraph engine");
  lines.push(`  setting: ${configuredEnginePath(engineSetting())}`);
  lines.push(
    `  supported range: >= ${MIN_ENGINE_VERSION} (tested with ${TESTED_ENGINE_VERSION})`,
  );
  if (activeProbe) {
    lines.push(`  executable: ${activeProbe.executable}`);
    lines.push(`  status: ${activeProbe.status}`);
    lines.push(`  ${activeProbe.message}`);
  } else {
    lines.push("  status: engine not found");
    lines.push(
      `  install: ${INSTALL_COMMAND}, or download a prebuilt binary from ${RELEASES_URL}`,
    );
  }
  lines.push(
    `  language server: ${
      client?.isRunning()
        ? "running"
        : client
          ? "not running"
          : "not connected"
    }`,
  );
  return lines.join("\n");
}

async function showEngineStatus(): Promise<void> {
  logChannel?.appendLine("");
  logChannel?.appendLine(engineStatusReport());
  if (serverCapabilities) {
    logChannel?.appendLine(formatCapabilityReport(serverCapabilities));
  }
  logChannel?.show(true);
  if (!activeProbe) {
    void promptEngineMissing();
  }
}

async function showCapabilities(): Promise<void> {
  if (!serverCapabilities) {
    const choice = await vscode.window.showWarningMessage(
      "The Selagraph language server is not connected, so no capabilities are reported.",
      "Restart Server",
      "Locate Engine",
    );
    await handleEngineAction(choice);
    return;
  }
  logChannel?.appendLine("");
  logChannel?.appendLine(formatCapabilityReport(serverCapabilities));
  logChannel?.show(true);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  logChannel ??= vscode.window.createOutputChannel("Selagraph");
  traceChannel ??= vscode.window.createOutputChannel("Selagraph LSP Trace");
  statusBar ??= vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100,
  );
  statusBar.command = "selagraph.engineStatus";
  context.subscriptions.push(statusBar, logChannel, traceChannel);

  context.subscriptions.push(
    vscode.commands.registerCommand("selagraph.restartServer", async () => {
      await restartClient({ prompt: false });
    }),
    vscode.commands.registerCommand("selagraph.locateEngine", async () => {
      await locateEngine();
    }),
    vscode.commands.registerCommand("selagraph.installEngine", async () => {
      await installEngine();
    }),
    vscode.commands.registerCommand("selagraph.engineStatus", async () => {
      await showEngineStatus();
    }),
    vscode.commands.registerCommand("selagraph.showCapabilities", async () => {
      await showCapabilities();
    }),
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("selagraph.enginePath")) {
        await restartClient({ prompt: true });
        return;
      }
      if (event.affectsConfiguration("selagraph.locale")) {
        await forwardLocale();
      }
    }),
  );
  await restartClient({ prompt: true });
}

export async function deactivate(): Promise<void> {
  generation += 1;
  await stopClient();
  traceChannel?.dispose();
  traceChannel = undefined;
  logChannel?.dispose();
  logChannel = undefined;
  statusBar?.dispose();
  statusBar = undefined;
  activeProbe = undefined;
  serverCapabilities = undefined;
}
