// Pure helpers shared by the extension and its tests. This module does not
// import `vscode` so it can be tested with plain Node.

export const DEFAULT_ENGINE_PATH = "selagraph";

/** The subcommand of the engine that serves the language server. */
export const LSP_SUBCOMMAND = "lsp";

/** The LSP notification that forwards a changed `selagraph.locale` setting. */
export const DID_CHANGE_CONFIGURATION = "workspace/didChangeConfiguration";

/**
 * The language ids the extension contributes and sends to the language
 * server: Selagraph documents (`.sel`) and Selagraph model files (`.selm`,
 * `.lml`).
 */
export const DOCUMENT_LANGUAGES = ["selagraph", "selagraph-model"] as const;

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

/**
 * The configured diagnostic locale tag, or `undefined` when unset or blank
 * (the engine then follows each document's own `locale`).
 */
export function configuredLocale(value: string | undefined | null): string | undefined {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * The `initializationOptions` sent with the LSP `initialize` request. The
 * engine reads `params.initializationOptions.locale` as the session's
 * diagnostic locale (`en`, `ja`, `fr`, or any locale tag).
 */
export function initializationOptions(
  locale: string | undefined | null,
): { locale?: string } {
  const configured = configuredLocale(locale);
  return configured ? { locale: configured } : {};
}

/**
 * The params of the `workspace/didChangeConfiguration` notification. The
 * engine reads the locale at the top level of `params.settings` (for example
 * `/params/settings/locale`), not nested under a `selagraph` section. An
 * empty locale clears the session setting so documents follow their own
 * `locale`.
 */
export function configurationNotification(
  locale: string | undefined | null,
): { settings: { locale: string } } {
  return { settings: { locale: configuredLocale(locale) ?? "" } };
}

/**
 * The document selector for the language client: `.sel` documents and
 * `.selm` / `.lml` model files, saved or untitled.
 */
export function documentSelector(): Array<{ scheme: string; language: string }> {
  return DOCUMENT_LANGUAGES.flatMap((language) => [
    { scheme: "file", language },
    { scheme: "untitled", language },
  ]);
}
