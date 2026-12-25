export interface PushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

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
