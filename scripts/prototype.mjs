import { createReadStream } from "node:fs";
import { createServer } from "node:http";

const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/delivery.js", ["delivery.js", "text/javascript; charset=utf-8"]],
  ["/fonts/bricolage-grotesque.woff2", ["fonts/bricolage-grotesque.woff2", "font/woff2"]],
  ["/fonts/noto-sans-bengali.woff2", ["fonts/noto-sans-bengali.woff2", "font/woff2"]]
]);

const port = Number(process.env.PROTOTYPE_PORT ?? 3003);

createServer((request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  const asset = assets.get(pathname);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }

  const [file, type] = asset;
  response.setHeader("Content-Type", type);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(new URL(`../${file}`, import.meta.url)).pipe(response);
}).listen(port, "127.0.0.1", () => console.log(`Delivery prototype at http://127.0.0.1:${port}`));
