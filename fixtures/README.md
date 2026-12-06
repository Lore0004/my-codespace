# Bible connective fixtures

`bible-verses.json` is a local snapshot from the `bible` CLI (`NO_COLOR=1 bible verse '1 Samuel' 15 15`, etc.), with each reference prefix removed. Tests use the snapshot so they don't need the CLI, a network connection, or a specific local Bible configuration.

From `my-codespace/`:

```sh
node --test *.test.cjs
node --test --test-reporter=tap bible-connectives.test.cjs
```

All verse expectations run at widths 24, 56, 120, and 400. A mismatch prints the expected and actual labels.
