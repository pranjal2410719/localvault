const NATIVE_HOST = "io.github.localvault.nm";
const PENDING_TTL_MS = 120000;

function sendNative(payload) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(NATIVE_HOST, payload, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message || "Native host error" });
          return;
        }
        resolve(resp || { ok: false, error: "Empty response from lvault-nm" });
      });
    } catch (err) {
      resolve({ ok: false, error: String(err) });
    }
  });
}

async function setPendingSave(tabId, data) {
  const key = `pending_${tabId}`;
  if (!data) {
    await chrome.storage.session.remove(key);
    return { ok: true };
  }
  await chrome.storage.session.set({
    [key]: { ...data, ts: Date.now() },
  });
  return { ok: true };
}

async function getPendingSave(tabId) {
  const key = `pending_${tabId}`;
  const res = await chrome.storage.session.get(key);
  const entry = res[key];
  if (!entry) return { ok: true, pending: null };
  if (Date.now() - entry.ts > PENDING_TTL_MS) {
    await chrome.storage.session.remove(key);
    return { ok: true, pending: null };
  }
  return { ok: true, pending: entry };
}

async function captureCredential(tabId, data) {
  if (!data || !data.password) return { ok: true, pending: null };
  const pending = {
    mode: "save",
    existingId: "",
    title: data.title || data.host,
    host: data.host,
    origin: data.origin,
    username: data.username || "",
    password: data.password,
  };
  await setPendingSave(tabId, pending);

  const lookup = await sendNative({ op: "lookup_url", url: data.url || data.origin });
  if (lookup.ok && Array.isArray(lookup.items)) {
    const exact = lookup.items.find(
      (it) => (it.username || "").toLowerCase() === pending.username.toLowerCase()
    );
    if (exact) {
      if (exact.password === pending.password) {
        await setPendingSave(tabId, null);
        return { ok: true, pending: null };
      }
      pending.mode = "update";
      pending.existingId = exact.id;
      pending.title = exact.title || data.host;
      await setPendingSave(tabId, pending);
    }
  }
  return { ok: true, pending };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = (sender && sender.tab && sender.tab.id) || msg.tabId || 0;

  (async () => {
    if (!msg || !msg.type) {
      sendResponse({ ok: false, error: "Invalid message" });
      return;
    }
    switch (msg.type) {
      case "native":
        sendResponse(await sendNative(msg.payload));
        return;
      case "capture_credential":
        sendResponse(await captureCredential(tabId, msg.data));
        return;
      case "set_pending_save":
        sendResponse(await setPendingSave(tabId, msg.data));
        return;
      case "get_pending_save":
        sendResponse(await getPendingSave(tabId));
        return;
      case "clear_pending_save":
        sendResponse(await setPendingSave(tabId, null));
        return;
      default:
        sendResponse({ ok: false, error: `Unknown message type: ${msg.type}` });
    }
  })();

  return true;
});
