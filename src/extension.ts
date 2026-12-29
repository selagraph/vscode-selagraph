import * as vscode from "vscode";
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";

import { configuredEnginePath, serverArguments } from "./protocol";

let client: LanguageClient | undefined;
let traceChannel: vscode.OutputChannel | undefined;

function enginePath(): string {
  return configuredEnginePath(
    vscode.workspace.getConfiguration("selagraph").get<string>("enginePath"),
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
    documentSelector: [
      { scheme: "file", language: "selagraph" },
      { scheme: "untitled", language: "selagraph" },
    ],
    outputChannelName: "Selagraph Language Server",
    traceOutputChannel: traceChannel,
    synchronize: {
      configurationSection: "selagraph",
    },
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
