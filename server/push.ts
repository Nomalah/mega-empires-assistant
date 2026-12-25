import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateVAPIDKeys, sendNotification, type PushSubscription, type VapidKeys } from "web-push";

export interface PushMessage {
  title: string;
  body: string;
  url: string;
}

export interface Pusher {
  publicKey: string;
  /** Resolves to false when the subscription is dead and should be forgotten. */
  send(subscription: PushSubscription, message: PushMessage): Promise<boolean>;
}

// Subscriptions come from browsers, so only post to the services browsers really use.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /\.push\.apple\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
];

export function parseSubscription(value: unknown): PushSubscription | null {
  const v = value as PushSubscription | null;
  if (typeof v?.endpoint !== "string" || typeof v.keys?.p256dh !== "string" || typeof v.keys.auth !== "string") return null;
  const url = URL.parse(v.endpoint);
  if (url?.protocol !== "https:" || url.port !== "" || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
  return { endpoint: v.endpoint, keys: { p256dh: v.keys.p256dh, auth: v.keys.auth } };
}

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
