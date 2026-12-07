import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: ["src/index.ts", "src/client.ts", "src/server.ts"],
    format: ["esm", "cjs"],
    platform: "node",
    dts: true,
  },
  {
    // ESM only: the CJS build turns the `next/image` default import into the whole module object.
    entry: ["src/image.tsx", "src/server-image.tsx"],
    format: ["esm"],
    platform: "node",
    dts: true,
    clean: false,
    deps: {
      neverBundle: ["next-thumbnail/image"],
      dts: { neverBundle: ["next-thumbnail/image"] },
    },
    // Rolldown warns that "use client" may not be preserved; it is, because it's on the entry module.
    checks: { moduleLevelDirective: false },
  },
]);
