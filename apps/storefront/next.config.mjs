import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import { appConfig } from "../../deploy/next-config.mjs";

export default function config(phase) {
  const shared = appConfig();

  if (phase !== PHASE_DEVELOPMENT_SERVER) return shared;

  return {
    ...shared,
    async rewrites() {
      return {
        beforeFiles: [
          { source: "/vendor/:path*", destination: "http://127.0.0.1:3001/vendor/:path*" },
          { source: "/backoffice/:path*", destination: "http://127.0.0.1:3002/backoffice/:path*" }
        ]
      };
    }
  };
}
