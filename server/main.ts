import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./app.ts";
import { webPusher } from "./push.ts";

const dataDir = resolve(process.env.DATA_DIR ?? "data");
const port = Number(process.env.PORT ?? 8080);
const hostPassword = process.env.HOST_PASSWORD;
const publicUrl = process.env.PUBLIC_URL;
if (!hostPassword || !publicUrl?.startsWith("https://")) {
  console.error("Set HOST_PASSWORD, and set PUBLIC_URL to your https:// address.");
  process.exit(1);
}

mkdirSync(dataDir, { recursive: true });
const server = createApp({
  dataDir,
  webDir: resolve(import.meta.dirname, "../dist"),
  hostPassword,
  pusher: webPusher(dataDir, publicUrl),
});
server.listen(port, () => console.log(`Listening on port ${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
