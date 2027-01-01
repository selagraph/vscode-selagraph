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

/**
 * The language-server capabilities the extension knows about. Engine 0.0.21
 * advertises all of them (`selagraph lsp` in selagraph/selagraph-rs). The
 * extension is a standard LSP client: it never claims a capability the
 * connected engine does not advertise, reads the capabilities from the
 * server's `initialize` result and enables each feature automatically when an
 * engine release adds it (references, semantic tokens, inlay hints, document
 * links and workspace symbols were added in engine 0.0.21, tracked by
 * selagraph/selagraph-rs#155).
 */
export interface ServerCapabilityDescriptor {
  /** The key in the LSP `ServerCapabilities` object. */
  key: string;
  /** A short human-readable name. */
  label: string;
  /** What the capability provides. */
  description: string;
  /** Whether the published engine advertises it today. */
  baseline: boolean;
}

export const SERVER_CAPABILITIES: ServerCapabilityDescriptor[] = [
  {
    key: "textDocumentSync",
    label: "Diagnostics",
    description:
      "Full-document sync and engine diagnostics (didOpen, didChange, didClose, publishDiagnostics).",
    baseline: true,
  },
  {
    key: "documentFormattingProvider",
    label: "Formatting",
    description: "Canonical whole-document formatting (textDocument/formatting).",
    baseline: true,
  },
  {
    key: "documentRangeFormattingProvider",
    label: "Range formatting",
    description:
      "Range formatting (textDocument/rangeFormatting; the engine returns the whole-document edit).",
    baseline: true,
  },
  {
    key: "hoverProvider",
    label: "Hover",
    description: "Type, slot and model documentation (textDocument/hover).",
    baseline: true,
  },
  {
    key: "definitionProvider",
    label: "Definition",
    description:
      "Type values, identifiers and template names to their declarations (textDocument/definition).",
    baseline: true,
  },
  {
    key: "completionProvider",
    label: "Completion",
    description:
      "Type values, slots and structural keys (textDocument/completion).",
    baseline: true,
  },
  {
    key: "documentSymbolProvider",
    label: "Document symbols",
    description:
      "Sections nested by heading depth (textDocument/documentSymbol).",
    baseline: true,
  },
  {
    key: "renameProvider",
    label: "Rename",
    description: "Identifier and reference rename (textDocument/rename).",
    baseline: true,
  },
  {
    key: "codeActionProvider",
    label: "Code actions",
    description:
      "Diagnostic suggestions and source.fixAll formatting (textDocument/codeAction).",
    baseline: true,
  },
  {
    key: "referencesProvider",
    label: "References",
    description:
      "Find all references to identifiers, type values and templates in the document and in workspace documents (textDocument/references; engine 0.0.21).",
    baseline: true,
  },
  {
    key: "semanticTokensProvider",
    label: "Semantic tokens",
    description:
      "Semantic token highlighting: namespaces, types, slots, variables, keywords, strings, numbers, comments and more under the engine's fixed legend (textDocument/semanticTokens/full; engine 0.0.21).",
    baseline: true,
  },
  {
    key: "inlayHintProvider",
    label: "Inlay hints",
    description:
      "Inlay hints: the class of a type: declaration and the declared type of each typed slot (textDocument/inlayHint; engine 0.0.21).",
    baseline: true,
  },
  {
    key: "documentLinkProvider",
    label: "Document links",
    description:
      "Document links for use ... from model imports and include paths (textDocument/documentLink; engine 0.0.21).",
    baseline: true,
  },
  {
    key: "workspaceSymbolProvider",
    label: "Workspace symbols",
    description:
      "Workspace symbol search over the sections, typed blocks, identifiers and templates of open documents and workspace roots (workspace/symbol; engine 0.0.21).",
    baseline: true,
  },
];

/** The advertised value of a capability key, or `undefined`. */
export function capabilityValue(
  capabilities: Record<string, unknown> | undefined | null,
  key: string,
): unknown {
  if (!capabilities || typeof capabilities !== "object") {
    return undefined;
  }
  return capabilities[key];
}

/**
 * Whether a server capability is advertised. A capability value of
 * `undefined`, `null` or `false` is not advertised; `true`, a number (for
 * example `textDocumentSync: 1`) and an options object are.
 */
export function isCapabilityAdvertised(
  capabilities: Record<string, unknown> | undefined | null,
  key: string,
): boolean {
  const value = capabilityValue(capabilities, key);
  return value !== undefined && value !== null && value !== false;
}

export interface DescribedCapability extends ServerCapabilityDescriptor {
  advertised: boolean;
}

/** Describe every known capability against the server's `initialize` result. */
export function describeServerCapabilities(
  capabilities: Record<string, unknown> | undefined | null,
): DescribedCapability[] {
  return SERVER_CAPABILITIES.map((descriptor) => ({
    ...descriptor,
    advertised: isCapabilityAdvertised(capabilities, descriptor.key),
  }));
}

/** The labels of the capabilities the connected engine advertises. */
export function advertisedCapabilityLabels(
  capabilities: Record<string, unknown> | undefined | null,
): string[] {
  return describeServerCapabilities(capabilities)
    .filter((entry) => entry.advertised)
    .map((entry) => entry.label);
}

/** A text report of the connected engine's capabilities. */
export function formatCapabilityReport(
  capabilities: Record<string, unknown> | undefined | null,
): string {
  const described = describeServerCapabilities(capabilities);
  const advertised = described.filter((entry) => entry.advertised);
  const missingBaseline = described.filter(
    (entry) => entry.baseline && !entry.advertised,
  );
  const optional = described.filter((entry) => !entry.baseline);
  const lines: string[] = [];
  lines.push("Selagraph language server capabilities");
  if (!capabilities) {
    lines.push("  (the language server is not connected)");
    return lines.join("\n");
  }
  lines.push("Advertised by the connected engine:");
  if (advertised.length === 0) {
    lines.push("  (none)");
  }
  for (const entry of advertised) {
    lines.push(`  [x] ${entry.label} (${entry.key})`);
  }
  if (missingBaseline.length > 0) {
    lines.push(
      "Not advertised by this engine (advertised by the current engine 0.0.21; older engines omit capabilities added in a later release):",
    );
    for (const entry of missingBaseline) {
      lines.push(`  [ ] ${entry.label} (${entry.key})`);
    }
  }
  const pending = optional.filter((entry) => !entry.advertised);
  if (optional.length > 0) {
    lines.push(
      "Optional capabilities (feature-detected; enabled automatically when the engine advertises them):",
    );
    for (const entry of optional) {
      lines.push(`  [${entry.advertised ? "x" : " "}] ${entry.label} (${entry.key})`);
    }
  }
  return lines.join("\n");
}
