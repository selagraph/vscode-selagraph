# Changelog

## Unreleased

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
