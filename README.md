# Selagraph for VS Code

[![CI](https://github.com/selagraph/vscode-selagraph/actions/workflows/ci.yml/badge.svg)](https://github.com/selagraph/vscode-selagraph/actions/workflows/ci.yml)
[![Visual Studio Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/selagraph.selagraph?label=Marketplace)](https://marketplace.visualstudio.com/items?itemName=selagraph.selagraph)
[![Open VSX Version](https://img.shields.io/open-vsx/v/selagraph/selagraph?label=Open%20VSX)](https://open-vsx.org/extension/selagraph/selagraph)

Official VS Code extension for [Selagraph](https://www.selagraph.org), the
model graph authoring language.

It provides:

- Syntax highlighting for `.sel` documents (TextMate grammar
  `source.selagraph`, generated from the same rules as the
  [`selagraph/tree-sitter-selagraph`](https://github.com/selagraph/tree-sitter-selagraph)
  highlight queries).
- Syntax highlighting and folding for `.selm` Selagraph model files and
  `.lml` LutaML model schemas (language `selagraph-model`, TextMate grammar
  `source.selagraph.model`), including `profile`, `region`, `///`
  documentation comments and `@since` / `@deprecated` annotations.
- Snippets for documents (typed sections and blocks, `use ... from`, `data`
  blocks, templates, views, `for`, `repeat`, `if`, `let`, `assert`, security
  classification and protection) and models (`model`, `namespace`, `class`,
  `attribute`, `enum`, `mapping`, `profile`, content models, `region`,
  `projection`, `fn`, `surface`, `config`, `meta`, `shorthand`, documentation
  comments and annotations).
- A language client that starts `selagraph lsp` over stdin/stdout and serves
  the engine's diagnostics, formatting, hover, definition, completion,
  document symbols, rename and code actions for both documents and model
  files. Go-to-definition on a type opens its declaration in the model file
  (`.selm` or `.lml`) with the model grammar.
- Engine discovery, version validation and setup: the extension finds the
  engine on `PATH` or in the cargo/workspace locations, validates its version,
  and offers to install (`cargo install selagraph-cli`) or locate the
  executable and write `selagraph.enginePath`.
- A configurable engine path (`selagraph.enginePath`) and diagnostic locale
  (`selagraph.locale`).

## Install

### The extension

Install from the Visual Studio Marketplace (`selagraph.selagraph`):

```sh
code --install-extension selagraph.selagraph
```

or from [Open VSX](https://open-vsx.org/extension/selagraph/selagraph) in
VS Code-compatible editors (VSCodium, Cursor, Windsurf, ...):

```sh
code --install-extension selagraph.selagraph
```

Or install a `.vsix` from a release or a local build:

```sh
code --install-extension selagraph-0.1.0.vsix
```

Releases are published from tags `v<major>.<minor>.<patch>` by
`.github/workflows/release.yml`; see [Releasing](#releasing-and-tag-policy).

### The Selagraph engine

The extension runs `<engine> lsp`; every document and model file is parsed by
that engine and no rule is reimplemented in the extension. Install the engine
so `selagraph` is on `PATH`, or point `selagraph.enginePath` at the executable.

**From the extension.** On startup the extension discovers the engine and
validates its version (minimum **0.0.15**, the first release with localized
LSP diagnostics and `.selm` model files; tested with **0.0.19**). If it is
missing or too old it offers:

- **Install Engine** — opens an integrated terminal running
  `cargo install selagraph-cli` (needs the Rust toolchain on `PATH`);
- **Locate Engine** — a file picker that validates the chosen executable and
  writes `selagraph.enginePath`;
- **Open Releases** — the prebuilt engine binaries (below).

**Prebuilt binaries.** The self-contained binaries are attached to each
`selagraph-cli-v<version>` release on
[selagraph/selagraph-rs releases](https://github.com/selagraph/selagraph-rs/releases).
Download `selagraph-<target>.tar.gz` (or `.zip` on Windows), extract
`selagraph`, put it on `PATH`, or select it with **Selagraph: Locate Engine
Executable**. The published assets cover `x86_64-unknown-linux-gnu`,
`x86_64-unknown-linux-musl`, `aarch64-unknown-linux-gnu`,
`x86_64-apple-darwin`, `aarch64-apple-darwin` and `x86_64-pc-windows-msvc`.

**From crates.io.**

```sh
cargo install selagraph-cli
```

The engine links the native enprot stack (Botan 3, librnp), so `cargo
install` needs a C/C++ toolchain, `cmake`, `python3`, `git`, `pkg-config` and
a Botan 3 development package; see the
[selagraph-rs README](https://github.com/selagraph/selagraph-rs#native-prerequisites-enprot).
The prebuilt binaries above carry this stack statically.

**Discovery order.** With the default `selagraph.enginePath` of `selagraph`,
the extension checks `selagraph` on `PATH`, `$CARGO_HOME/bin/selagraph`
(`~/.cargo/bin/selagraph`), `~/.local/bin/selagraph`, and
`target/release/selagraph` / `target/debug/selagraph` in the workspace folder
or an ancestor (a local engine checkout build). A custom non-default
`selagraph.enginePath` is used as given and is not silently replaced by
another engine.

## Settings

| Setting | Default | Description |
|---|---|---|
| `selagraph.enginePath` | `selagraph` | Path or command name of the selagraph engine executable. With the default `selagraph` the extension discovers it (see above). Changing it restarts the language server. |
| `selagraph.locale` | `""` | Locale tag for diagnostic messages (for example `en`, `ja`, `fr`, or any BCP 47 tag). Empty follows each document's own `locale`. |
| `selagraph.trace.server` | `off` | Trace level of the LSP client (`off`, `messages`, `verbose`). |

`selagraph.locale` is sent to the engine as `initializationOptions.locale`
when the server starts, and subsequent changes are forwarded as
`workspace/didChangeConfiguration` settings (`{ "locale": "..." }`). Clearing
the setting sends an empty locale so diagnostics follow each document's own
`locale`.

## Commands

| Command | Action |
|---|---|
| `Selagraph: Restart Language Server` (`selagraph.restartServer`) | Re-discover the engine, validate it and restart the client. |
| `Selagraph: Locate Engine Executable` (`selagraph.locateEngine`) | Pick the engine executable, validate its version and save it to `selagraph.enginePath`. |
| `Selagraph: Install Engine (cargo install selagraph-cli)` (`selagraph.installEngine`) | Run `cargo install selagraph-cli` in an integrated terminal (checks that `cargo` is available first). |
| `Selagraph: Show Engine Status` (`selagraph.engineStatus`) | Write the engine path, version, validation result and language-server state to the **Selagraph** output channel. Also the status-bar item. |
| `Selagraph: Show Language Server Capabilities` (`selagraph.showCapabilities`) | Write the capabilities the connected engine advertises and the optional capabilities it does not advertise yet. |

The status bar shows the validated engine version (`Selagraph 0.0.19`), or a
warning/error when the engine is missing, unavailable or older than the
minimum. The **Selagraph** output channel carries the discovery log, engine
messages and the capability report.

## File conventions

| Suffix | Language id | Grammar | Content |
|---|---|---|---|
| `.sel` | `selagraph` | `source.selagraph` | A Selagraph document. |
| `.selm` | `selagraph-model` | `source.selagraph.model` | A Selagraph model: LutaML LML plus the document profile (`profile`, `region`, `///` docs, `@since` / `@deprecated`). |
| `.lml` | `selagraph-model` | `source.selagraph.model` | A plain imported LutaML LML schema. |

A document imports a model with `use rice from "models/rice.selm"`; the model
file opens with the model language when definition jumps to it.

## Snippets

Snippets are registered for both `selagraph` and `selagraph-model` in
`snippets/selagraph.json`. Type a prefix and accept the suggestion:

| Prefix | Inserts |
|---|---|
| `use` | `use <module> from "models/<module>.selm"` |
| `type` | Typed section heading with `type:` and `id:` |
| `block` | Typed `{ ... }` block |
| `template` / `view` | Template constructor and view declaration |
| `for` / `forlimit` / `repeat` / `if` | Iteration and conditional expansion |
| `let` / `assert` | Binding and assertion |
| `data` / `include` | Data block import and document include |
| `security` / `classification` / `protected` | Classification scope, node classification and protected block |
| `profile` / `class` / `content` | Model profile, class and content model |
| `model` / `namespace` / `attribute` / `enum` / `mapping` | LML model declarations |
| `region` / `projection` / `fn` / `surface` / `config` / `meta` / `shorthand` | Model profile declarations |
| `doc` / `since` / `deprecated` | `///` documentation and version annotations |

## Language server capabilities

The extension is a standard LSP client: it sends the document selector and
`initializationOptions` and lets the server's `initialize` result decide
which features are active. It never claims a capability the connected engine
does not advertise.

The published engine (`selagraph lsp`, selagraph/selagraph-rs 0.0.19)
advertises:

- `textDocument/didOpen`, `didChange`, `didClose` — diagnostics published
  through LSP `textDocument/publishDiagnostics`; messages follow
  `selagraph.locale` (or the document's own `locale`);
- `textDocument/formatting` and `textDocument/rangeFormatting` — the engine's
  canonical form (a range-formatting request returns the same whole-document
  edit);
- `textDocument/hover` — the type, slot and model that declare the node under
  the cursor;
- `textDocument/definition` — type values to their class declarations in the
  imported `.selm` / `.lml` model file, identifiers to their declarations,
  template names to their templates;
- `textDocument/completion` — type values after `type:`, slots and structural
  keys;
- `textDocument/documentSymbol` — sections nested by heading depth;
- `textDocument/rename` — identifiers and their `#id` / `[[id]]` references;
- `textDocument/codeAction` — diagnostic suggestions and a `source.fixAll`
  formatting action.

**Optional capabilities are feature-detected.** `referencesProvider`,
`semanticTokensProvider`, `inlayHintProvider`, `documentLinkProvider` and
`workspaceSymbolProvider` are tracked by
[selagraph/selagraph-rs#155](https://github.com/selagraph/selagraph-rs/issues/155)
and are not advertised by the current engine. The extension describes them as
optional, reports them as not advertised, and enables them automatically when
a connected engine release advertises them — no extension release is needed
for the client to use them. Run **Selagraph: Show Language Server
Capabilities** (or read the **Selagraph** output channel) to see what the
connected engine advertises.

The document selector covers `selagraph` (`.sel`) and `selagraph-model`
(`.selm`, `.lml`) for saved and untitled documents.

## Language configuration

`language-configuration.json` defines `//` line comments, `{}`, `[]` and `()`
brackets and auto-closing pairs, a word pattern for Selagraph names, and
indentation/folding rules for `{ … }` blocks and `key:` declarations.

`language-configuration-model.json` defines `//` and `///` comments, brackets
and auto-closing pairs, a word pattern that includes `@` annotations, and
indentation and folding rules for model, class, enum, mapping, region, profile
and localized `title: { ... }` blocks.

## Build

```sh
npm install
npm run compile
npm test
npm run test:engine          # smoke test against an installed engine (skips if absent)
npm run smoke                # same, but fails when no engine is installed
npx @vscode/vsce package
```

`vsce package` produces `selagraph-0.1.0.vsix`, which can be installed with
`code --install-extension selagraph-0.1.0.vsix`.

`tests/engine-smoke.mjs` runs against a published engine release: set
`SELAGRAPH_ENGINE=/path/to/selagraph` (or put `selagraph` on `PATH`), and it
validates `selagraph --version`, starts `selagraph lsp`, performs the LSP
`initialize` / `shutdown` handshake, checks that every baseline capability is
advertised and that the capability report matches the server's result.

### Local development

Press F5 in VS Code with this folder open to launch an Extension Development
Host. Open any `.sel` document or `.selm` model file; the engine path and
locale can be set in settings:

```json
{
  "selagraph.enginePath": "/abs/path/to/target/debug/selagraph",
  "selagraph.locale": "en"
}
```

## Releasing and tag policy

The version is the owner's decision. No automation bumps `package.json`,
stages a version commit or pushes a tag.

1. Move the `Unreleased` entries of `CHANGELOG.md` under a `## <version>`
   heading and set the same version in `package.json` (through a reviewed
   branch/PR; never commit to `main`).
2. Verify the release inputs locally:
   `node tools/check-release-tag.mjs v<version>` (the tag must match
   `package.json` and the changelog heading).
3. The owner pushes the tag `v<major>.<minor>.<patch>`, or runs the **release**
   workflow manually with the tag as input.

`.github/workflows/release.yml` then:

- **verify** — checks the tag (`tools/check-release-tag.mjs`), compiles, runs
  `npm test`, packages the VSIX with `@vscode/vsce`, checks that the VSIX
  carries `out/extension.js`, `out/engine.js`, the model grammar and
  `package.json`, and uploads the VSIX artifact;
- **smoke** — downloads the published `selagraph-cli-v0.0.19` engine release
  from `selagraph/selagraph-rs` and runs `tests/engine-smoke.mjs --require`
  (version check, LSP handshake and capability validation);
- **publish** — publishes the VSIX to the VS Code Marketplace and Open VSX.

Publishing authentication is configured by the owner and is never stored in
the repository:

- **VS Code Marketplace** — trusted publishing (OIDC) registered for this
  repository and workflow on the `selagraph` publisher with the permission
  `id-token: write`; or the `VSCE_PAT` secret. The workflow runs
  `vsce publish --oidc` when `VSCE_PAT` is unset and
  `vsce publish --pat "$VSCE_PAT"` when it is set;
- **Open VSX** — trusted publishing (OIDC) registered at
  <https://open-vsx.org/user-settings/trusted-publishers> for the `selagraph`
  namespace; or the `OVSX_PAT` secret. The workflow runs
  `ovsx publish --trusted-publishing` when `OVSX_PAT` is unset and
  `ovsx publish --pat "$OVSX_PAT"` when it is set.

`vsce --oidc` (trusted publishing) requires `@vscode/vsce` 4.x, and
`ovsx --trusted-publishing` requires `ovsx` 1.5.x; both are pinned in
`devDependencies`. Without credentials the publish job fails before any
upload, and the workflow never creates tags or commits.

## Repository layout

- `src/extension.ts` — the language client lifecycle, engine discovery and
  bootstrap commands, status bar and capability reporting.
- `src/engine.ts` — pure engine discovery, version parsing/validation and
  probing helpers (no `vscode` import; tested with plain Node).
- `src/protocol.ts` — pure helpers for the engine path, server arguments,
  document selector, snippet/initialization settings, locale forwarding and
  the server capability descriptors.
- `syntaxes/selagraph.tmLanguage.json` — the TextMate grammar for `.sel`
  (`source.selagraph`), mirrored from `selagraph/tree-sitter-selagraph`.
- `syntaxes/selagraph-model.tmLanguage.json` — the TextMate grammar for
  `.selm` and `.lml` (`source.selagraph.model`).
- `snippets/selagraph.json` — document and model snippets.
- `language-configuration.json` — comments, brackets, indentation and folding
  for Selagraph documents.
- `language-configuration-model.json` — the same for model files.
- `tests/` — Node tests for the manifest, grammars, snippets, language
  configurations, protocol/engine helpers and release policy, plus
  `engine-smoke.mjs` for a published engine.
- `tools/check-release-tag.mjs` — the release tag / version / changelog check.
- `.github/workflows/ci.yml` — compile, test and package on push and pull
  request.
- `.github/workflows/release.yml` — tagged release: verify, engine smoke test
  and publish to the Marketplace and Open VSX.

## License

MIT. See [LICENSE](LICENSE).
