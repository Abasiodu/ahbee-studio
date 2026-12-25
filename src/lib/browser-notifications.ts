export async function showBrowserNotification(title: string, options?: NotificationOptions): Promise<boolean> {
  if (typeof window === "undefined" || typeof Notification === "undefined" || !("serviceWorker" in navigator)) return false;
  if (Notification.permission !== "granted") return false;

  try {
    let registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    if (!registration.active) {
      const readyRegistration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 4000)),
      ]);
      if (readyRegistration) registration = readyRegistration;
    }
    if (!registration.active) return false;
    await registration.showNotification(title, options);
    return true;
  } catch {
    return false;
  }
}
