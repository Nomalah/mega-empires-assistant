import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateVAPIDKeys, sendNotification, type VapidKeys } from "web-push";
import type { Pusher } from "../shared/push.ts";

export function webPusher(dataDir: string, contact: string): Pusher {
  const path = join(dataDir, "vapid.json");
  if (!existsSync(path)) writeFileSync(path, JSON.stringify(generateVAPIDKeys()), { mode: 0o600 });
  const { publicKey, privateKey } = JSON.parse(readFileSync(path, "utf8")) as VapidKeys;
  return {
    publicKey,
    async send(subscription, message) {
      try {
        await sendNotification(subscription, JSON.stringify(message), {
          vapidDetails: { subject: contact, publicKey, privateKey },
          TTL: 900,
          urgency: "high",
          timeout: 10_000,
        });
        return true;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) return false;
        console.error(`Push failed (${status ?? (error as Error).message})`);
        return true;
      }
    },
  };
}
