import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// The offline queue, realtime and timer helpers live in ../src/client (already unit-tested); reuse, don't copy.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@backend": fileURLToPath(new URL("../src/client", import.meta.url)) } },
  server: { fs: { allow: [".."] } },
});
