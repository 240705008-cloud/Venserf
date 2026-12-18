import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  server: {
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, "index.html"),
        account: resolve(root, "account.html"),
        vendor: resolve(root, "vendor.html"),
        "vendor-detail": resolve(root, "vendor-detail.html"),
      },
    },
  },
});
