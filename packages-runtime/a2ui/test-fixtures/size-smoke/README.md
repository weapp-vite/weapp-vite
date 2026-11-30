# A2UI production size smoke

This fixture builds the same minimal WeChat app twice:

- `stock` passes the catalog document to the regular A2UI session.
- `precompiled` compiles that catalog during the build and passes only its id to the runtime session.

Both variants render the same input, preview and action button. The headless runtime check proves catalog validation, writable data binding and action context before reporting bytes.

Build the owning packages, then run:

```bash
pnpm --filter weapp-vite build
pnpm --filter @weapp-vite/miniprogram-automator build
pnpm --filter @wevu/a2ui... build
node packages-runtime/a2ui/test-fixtures/size-smoke/run.ts both
```

The result reports total, main-package and A2UI-subpackage bytes. The comparison uses production minification and identical source, catalog, compiler and renderer files. It also rejects a precompiled output that contains Zod catalog tooling or a main-package import into the A2UI subpackage.
