# Selagraph for VS Code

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
  the engine's diagnostics, formatting, hover, definition,
  completion, document symbols, rename and code actions for both documents and
  model files. Go-to-definition on a type opens its declaration in the model
  file (`.selm` or `.lml`) with the model grammar.
- A configurable engine path (`selagraph.enginePath`) and diagnostic locale
  (`selagraph.locale`).

## Requirements

Install the Selagraph engine so `selagraph` is on `PATH`, or point
`selagraph.enginePath` at the executable:

```sh
cargo install --path selagraph-cli --git https://github.com/selagraph/selagraph-rs
# or, from a checkout:
cargo build -p selagraph-cli --release
```

The extension runs `<enginePath> lsp`. Every document and model file is parsed
by that engine; no rule is reimplemented in the extension.

## Settings

| Setting | Default | Description |
|---|---|---|
| `selagraph.enginePath` | `selagraph` | Path to the selagraph engine executable. |
| `selagraph.locale` | `""` | Locale tag for diagnostic messages (for example `en`, `ja`, `fr`, or any BCP 47 tag). Empty follows each document's own `locale`. |
| `selagraph.trace.server` | `off` | Trace level of the LSP client (`off`, `messages`, `verbose`). |

`selagraph.locale` is sent to the engine as `initializationOptions.locale`
when the server starts, and subsequent changes are forwarded as
`workspace/didChangeConfiguration` settings (`{ "locale": "..." }`). Clearing
the setting sends an empty locale so diagnostics follow each document's own
`locale`.

Changing `selagraph.enginePath` restarts the language server. The command
**Selagraph: Restart Language Server** (`selagraph.restartServer`) restarts it
on demand.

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

The extension connects to the engine's server (`selagraph lsp`), which
advertises and implements:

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
npx @vscode/vsce package
```

`vsce package` produces `selagraph-0.1.0.vsix`, which can be installed with
`code --install-extension selagraph-0.1.0.vsix`.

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

## Repository layout

- `src/extension.ts` — the language client lifecycle and settings handling.
- `src/protocol.ts` — pure helpers for the engine path, server arguments,
  document selector, snippet/initialization settings and locale forwarding.
- `syntaxes/selagraph.tmLanguage.json` — the TextMate grammar for `.sel`
  (`source.selagraph`), mirrored from `selagraph/tree-sitter-selagraph`.
- `syntaxes/selagraph-model.tmLanguage.json` — the TextMate grammar for
  `.selm` and `.lml` (`source.selagraph.model`).
- `snippets/selagraph.json` — document and model snippets.
- `language-configuration.json` — comments, brackets, indentation and folding
  for Selagraph documents.
- `language-configuration-model.json` — the same for model files.
- `tests/` — Node tests for the manifest, grammars, snippets, language
  configurations and protocol helpers.
- `.github/workflows/ci.yml` — compile, test and package.

## License

MIT. See [LICENSE](LICENSE).
