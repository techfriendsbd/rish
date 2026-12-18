import { fileURLToPath } from "node:url";

export function appConfig(basePath = "") {
  return {
    basePath,
    poweredByHeader: false,
    transpilePackages: ["@rish/core", "@rish/db"],
    turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) }
  };
}
