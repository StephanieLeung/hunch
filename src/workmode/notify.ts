/**
 * Desktop notifications for the stretch break (Notifications API). Optional:
 * if the browser doesn't support them or the user said no, these do nothing
 * and the voice line plus the widget carry the reminder.
 */

const supported = () => typeof window !== 'undefined' && 'Notification' in window

/** Asks once (call from a click). Never throws; resolves with the permission. */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!supported()) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

/**
 * Shows a notification if allowed. A newer one with the same tag replaces the
 * old one, so repeats never stack. Returns a function that closes it.
 */
export function showNotification(
  title: string,
  { body, tag = 'hunch', onClick }: { body?: string; tag?: string; onClick?: () => void } = {},
): () => void {
  if (!supported() || Notification.permission !== 'granted') return () => {}
  try {
    const n = new Notification(title, { body, tag, icon: '/favicon.ico' })
    n.onclick = () => {
      window.focus()
      n.close()
      onClick?.()
    }
    return () => n.close()
  } catch {
    // Some platforms only allow notifications from a service worker.
    return () => {}
  }
}
