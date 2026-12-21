self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const tab = windows.find((w) => w.url === self.registration.scope);
      if (tab) await tab.focus();
      else await self.clients.openWindow(self.registration.scope);
    })(),
  );
});
