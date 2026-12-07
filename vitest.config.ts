import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "next-thumbnail/image": fileURLToPath(new URL("./src/image.tsx", import.meta.url)),
    },
  },
});
