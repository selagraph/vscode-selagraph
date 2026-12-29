# Selagraph for VS Code

Official VS Code extension for [Selagraph](https://www.selagraph.org), the
model graph authoring language.

It provides:

- Syntax highlighting for `.sel` documents (TextMate grammar
  `source.selagraph`, generated from the same rules as the
  [`selagraph/tree-sitter-selagraph`](https://github.com/selagraph/tree-sitter-selagraph)
  highlight queries).
- A language client that starts `selagraph lsp` over stdin/stdout and serves
  the engine's diagnostics, formatting, range formatting, hover, definition,
  completion, document symbols, rename and code actions.
- A configurable engine path: `selagraph.enginePath` (default `selagraph`).

## Requirements

Install the Selagraph engine so `selagraph` is on `PATH`, or point
`selagraph.enginePath` at the executable:

```sh
cargo install --path selagraph-cli --git https://github.com/selagraph/selagraph-rs
# or, from a checkout:
cargo build -p selagraph-cli --release
```

The extension runs `<enginePath> lsp`. Every document is parsed by that
engine; no rule is reimplemented in the extension.

## Settings

| Setting | Default | Description |
|---|---|---|
| `selagraph.enginePath` | `selagraph` | Path to the selagraph engine executable. |
| `selagraph.trace.server` | `off` | Trace level of the LSP client (`off`, `messages`, `verbose`). |

Changing `selagraph.enginePath` restarts the language server. The command
**Selagraph: Restart Language Server** (`selagraph.restartServer`) restarts it
on demand.

## Language server capabilities

The extension connects to the engine's server (`selagraph lsp`), which
advertises and implements:

- `textDocument/didOpen`, `didChange`, `didClose` — diagnostics published
  through LSP `textDocument/publishDiagnostics`;
- `textDocument/formatting` and `textDocument/rangeFormatting` — the engine's
  canonical form;
- `textDocument/hover` — the type, slot and model that declare the node under
  the cursor;
- `textDocument/definition` — type values to their class declarations,
  identifiers to their declarations, template names to their templates;
- `textDocument/completion` — type values after `type:`, slots and structural
  keys;
- `textDocument/documentSymbol` — sections nested by heading depth;
- `textDocument/rename` — identifiers and their `#id` / `[[id]]` references;
- `textDocument/codeAction` — diagnostic suggestions and a `source.fixAll`
  formatting action.

## Language configuration

`language-configuration.json` defines `//` line comments, `{}`, `[]` and `()`
brackets and auto-closing pairs, a word pattern for Selagraph names, and
indentation/folding rules for `{ … }` blocks and `key:` declarations.

## Build

```sh
npm install
npm run compile
npm test
npx @vscode/vsce package
```

`vsce package` produces `selagraph-0.1.0.vsix`, which can be installed with
`code --install-extension selagraph-0.1.0.vsix`.

### Local development

Press F5 in VS Code with this folder open to launch an Extension Development
Host. Open any `.sel` document; the engine path can be set in settings:

```json
{
  "selagraph.enginePath": "/abs/path/to/target/debug/selagraph"
}
```

## Repository layout

- `src/extension.ts` — the language client lifecycle and settings handling.
- `src/protocol.ts` — pure helpers for the engine path and server arguments.
- `syntaxes/selagraph.tmLanguage.json` — the TextMate grammar (`source.selagraph`),
  mirrored from `selagraph/tree-sitter-selagraph`.
- `language-configuration.json` — comments, brackets, indentation, folding.
- `tests/` — Node tests for the manifest, grammar, language configuration and
  protocol helpers.
- `.github/workflows/ci.yml` — compile, test and package.

## License

MIT. See [LICENSE](LICENSE).
