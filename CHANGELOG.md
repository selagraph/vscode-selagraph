# Changelog

## Unreleased

- Verified against engine 0.0.21 (`TESTED_ENGINE_VERSION`): the five LSP
  capabilities added in engine 0.0.21 (`referencesProvider`,
  `semanticTokensProvider`, `inlayHintProvider`, `documentLinkProvider`,
  `workspaceSymbolProvider`, selagraph/selagraph-rs#155) are advertised by
  the current engine and described as such; the engine smoke test now creates
  a temporary workspace with a model and exercises `textDocument/references`,
  `textDocument/semanticTokens/full`, `textDocument/inlayHint`,
  `textDocument/documentLink` and `workspace/symbol` end to end. CI and the
  release workflow pin engine 0.0.21.
- Release workflow: the publish job runs `npm ci` so the pinned `@vscode/vsce`
  4.x and `ovsx` 1.5.x dev dependencies are used, and the VSIX content check
  also covers `out/protocol.js`. README documents the owner-gated release
  checklist (registry trusted publishing/tokens, version and changelog, tag,
  local VSIX and smoke verification, post-publish checks).
- Tagged release workflow (`.github/workflows/release.yml`): on a
  `v<version>` tag it verifies the tag against `package.json` and
  `CHANGELOG.md`, compiles, tests, packages the `.vsix` and checks its
  contents, downloads the published `selagraph-cli-v0.0.21` engine release and
  runs the engine smoke test (`tests/engine-smoke.mjs` — version validation,
  LSP `initialize`/`shutdown` handshake and capability validation), then
  publishes to the VS Code Marketplace (`vsce publish --oidc` trusted
  publishing, or `VSCE_PAT`) and Open VSX (`ovsx publish --trusted-publishing`,
  or `OVSX_PAT`). `@vscode/vsce` 4.x and `ovsx` 1.5.x are dev dependencies.
- Engine discovery and bootstrap: `src/engine.ts` discovers the engine from
  `selagraph.enginePath`, `PATH`, the cargo bin directory, `~/.local/bin` and
  workspace `target/release|debug` builds; validates `selagraph --version`
  against the minimum supported engine 0.0.15 (tested with 0.0.21); reports
  the engine state in the status bar and the **Selagraph** output channel.
  New commands **Selagraph: Locate Engine Executable** (validates the chosen
  executable and writes `selagraph.enginePath`),
  **Selagraph: Install Engine (cargo install selagraph-cli)** (runs
  `cargo install selagraph-cli` in an integrated terminal),
  **Selagraph: Show Engine Status** and
  **Selagraph: Show Language Server Capabilities**. A missing, unavailable or
  too-old engine starts a prompt with Install / Locate / Releases / Settings
  actions instead of a silent failure.
- Language server capabilities are feature-detected from the server's
  `initialize` result: the capability report lists the capabilities the
  connected engine advertises and the optional references, semantic tokens,
  inlay hints, document links and workspace symbols capabilities
  (`selagraph/selagraph-rs#155`), which the extension never claims and enables
  automatically when the engine advertises them.
- README install instructions corrected to the real channels: Marketplace /
  Open VSX install commands (`code --install-extension selagraph.selagraph`),
  a VSIX install, the prebuilt `selagraph-cli-v<version>` engine binaries
  from `selagraph/selagraph-rs` and `cargo install selagraph-cli` (with the
  native prerequisites noted), replacing the invalid
  `cargo install --path ... --git ...` combination; added Marketplace, Open
  VSX and CI badges, commands and release/tag policy.

- `.selm` Selagraph model files and `.lml` LutaML model schemas: new
  `selagraph-model` language, TextMate grammar `source.selagraph.model`
  (LML declarations plus `profile`, `region`, `///` documentation comments and
  `@since` / `@deprecated` annotations), model language configuration with
  folding, and language-client document selection so opening a model gets
  highlighting, folding and the language server. Definition targets in `.selm`
  files open with the model grammar.
- New `selagraph.locale` setting to choose the diagnostic locale (`en`, `ja`,
  `fr`, or any locale tag). It is sent to `selagraph lsp` through
  `initializationOptions.locale` and forwarded on change through
  `workspace/didChangeConfiguration` at the settings path the engine reads.
  An empty value follows each document's own `locale`.
- Snippets for Selagraph documents and models: typed sections and blocks,
  `use ... from`, `data` blocks, templates, views, `for`, `repeat`, `if`,
  `let`, `assert`, security classification and protection, and the model
  profile/class/content/region/projection/function declarations.
- Manifest description, keywords and documentation updated for `.selm`,
  `selagraph.locale` and snippets.

## 0.1.0

- Initial release: Selagraph language contribution (`.sel`), TextMate syntax
  highlighting, language configuration, and a language client for
  `selagraph lsp` with configurable `selagraph.enginePath`.
