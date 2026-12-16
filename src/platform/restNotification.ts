// Native iPhone app only: the rest timer's "rest is over" alert as a local
// notification, so it fires with the phone locked or Jim in the background
// (a web page can't do that). Permission is asked the first time a rest
// timer runs; if it's refused, the in-app alert still works.
import { LocalNotifications } from '@capacitor/local-notifications';

const REST_ID = 4201;
let permission: 'granted' | 'denied' | undefined;

async function allowed(): Promise<boolean> {
  if (permission) return permission === 'granted';
  let { display } = await LocalNotifications.checkPermissions();
  if (display === 'prompt' || display === 'prompt-with-rationale') ({ display } = await LocalNotifications.requestPermissions());
  permission = display === 'granted' ? 'granted' : 'denied';
  return permission === 'granted';
}

export async function cancelRestNotification(): Promise<void> {
  await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] });
}

export async function scheduleRestNotification(endAt: number): Promise<void> {
  await cancelRestNotification();
  if (!(await allowed())) return;
  await LocalNotifications.schedule({
    notifications: [{ id: REST_ID, title: 'Rest is over', body: 'Time for your next set.', schedule: { at: new Date(endAt), allowWhileIdle: true } }],
  });
}
