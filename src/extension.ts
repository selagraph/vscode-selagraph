import * as vscode from "vscode";
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";

import {
  DID_CHANGE_CONFIGURATION,
  configurationNotification,
  configuredEnginePath,
  configuredLocale,
  documentSelector,
  initializationOptions,
  serverArguments,
} from "./protocol";

let client: LanguageClient | undefined;
let traceChannel: vscode.OutputChannel | undefined;

function enginePath(): string {
  return configuredEnginePath(
    vscode.workspace.getConfiguration("selagraph").get<string>("enginePath"),
  );
}

function localeSetting(): string | undefined {
  return configuredLocale(
    vscode.workspace.getConfiguration("selagraph").get<string>("locale"),
  );
}

function createClient(): LanguageClient {
  const serverOptions: ServerOptions = {
    command: enginePath(),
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

async function startClient(): Promise<void> {
  const started = createClient();
  client = started;
  try {
    await started.start();
  } catch (error) {
    client = undefined;
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(
      `Selagraph language server could not start (enginePath: ${enginePath()}): ${message}`,
    );
  }
}

async function stopClient(): Promise<void> {
  const current = client;
  client = undefined;
  if (current) {
    await current.stop();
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
    void vscode.window.showErrorMessage(
      `Selagraph locale setting could not be sent to the language server: ${message}`,
    );
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  context.subscriptions.push(
    vscode.commands.registerCommand("selagraph.restartServer", async () => {
      await stopClient();
      await startClient();
    }),
  );
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("selagraph.enginePath")) {
        await stopClient();
        await startClient();
        return;
      }
      if (event.affectsConfiguration("selagraph.locale")) {
        await forwardLocale();
      }
    }),
  );
  await startClient();
}

export async function deactivate(): Promise<void> {
  await stopClient();
  traceChannel?.dispose();
  traceChannel = undefined;
}
