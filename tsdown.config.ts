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
    // thumbnail-image is its own entry so it stays a separate file that keeps "use client".
    entry: {
      "image/server": "src/image/server.tsx",
      "image/client": "src/image/client.tsx",
      "image/thumbnail-image": "src/image/thumbnail-image.tsx",
    },
    format: ["esm"],
    platform: "node",
    dts: true,
    clean: false,
    // Rolldown warns that "use client" may not be preserved; it is, because it's on the entry module.
    checks: { moduleLevelDirective: false },
  },
]);
