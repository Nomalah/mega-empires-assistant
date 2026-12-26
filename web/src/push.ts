import { call } from "./api.ts";

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isInstalled = matchMedia("(display-mode: standalone)").matches;
export const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function registerWorker() {
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
}

/** Turns on notifications for a player, or for a game master with the game's host token. Must be called from a tap the first time, because browsers only then show the permission prompt. */
export async function turnOnPush(code: string, token: string, role: "act" | "host" = "act"): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Notifications are blocked. Allow them for this site in your phone's settings.");
  const registration = await navigator.serviceWorker.ready;
  const { key } = await call<{ key: string }>("/push-key");
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await call(`/games/${code}/${role}`, { token, type: "subscribe", subscription: subscription.toJSON() });
}
