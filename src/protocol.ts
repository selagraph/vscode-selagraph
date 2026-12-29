// Pure helpers shared by the extension and its tests. This module does not
// import `vscode` so it can be tested with plain Node.

export const DEFAULT_ENGINE_PATH = "selagraph";

/** The subcommand of the engine that serves the language server. */
export const LSP_SUBCOMMAND = "lsp";

/** The arguments passed to the engine executable to start the server. */
export function serverArguments(): string[] {
  return [LSP_SUBCOMMAND];
}

/**
 * The configured engine path, falling back to `selagraph` when unset or
 * blank.
 */
export function configuredEnginePath(value: string | undefined | null): string {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_ENGINE_PATH;
}
