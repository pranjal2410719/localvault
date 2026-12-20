const contentEl = document.getElementById("content");
const errEl = document.getElementById("err");
const toastEl = document.getElementById("toast");
const openUiBtn = document.getElementById("open-ui");
const lockBtn = document.getElementById("lock-btn");

function showError(msg) {
  if (!msg) {
    errEl.style.display = "none";
    errEl.textContent = "";
  } else {
    errEl.style.display = "block";
    errEl.textContent = msg;
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  setTimeout(() => {
    if (toastEl.textContent === msg) toastEl.textContent = "";
  }, 2000);
}

function nativeCall(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "native", payload }, (resp) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(resp || { ok: false, error: "No response" });
    });
  });
}

function bgCall(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (resp) => {
      resolve(resp || { ok: false });
    });
  });
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0] : null;
}

openUiBtn.onclick = () => nativeCall({ op: "launch_ui" });
lockBtn.onclick = async () => {
  await nativeCall({ op: "lock" });
  render();
};

function makeItemCard(it, tabId, canFill) {
  const card = document.createElement("div");
  card.className = "card";
  const t = document.createElement("div");
  t.className = "title";
  t.textContent = it.title || it.url || "(untitled)";
  const s = document.createElement("div");
  s.className = "sub";
  s.textContent = it.username || "(no username)";

  const acts = document.createElement("div");
  acts.className = "actions";

  if (canFill && tabId) {
    const fillBtn = document.createElement("button");
    fillBtn.className = "primary";
    fillBtn.textContent = "Autofill";
    fillBtn.onclick = () => {
      chrome.tabs.sendMessage(tabId, {
        type: "autofill_from_popup",
        username: it.username || "",
        password: it.password || "",
      }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) {
          showToast("No login form detected on page");
        } else {
          window.close();
        }
      });
    };
    acts.appendChild(fillBtn);
  }

  if (it.username) {
    const cu = document.createElement("button");
    cu.textContent = "Copy User";
    cu.onclick = async () => {
      await navigator.clipboard.writeText(it.username);
      showToast("Username copied");
    };
    acts.appendChild(cu);
  }

  if (it.password) {
    const cp = document.createElement("button");
    cp.textContent = "Copy Pass";
    cp.onclick = async () => {
      await navigator.clipboard.writeText(it.password);
      showToast("Password copied");
    };
    acts.appendChild(cp);
  }

  if (it.totp_secret) {
    const ct = document.createElement("button");
    ct.textContent = "Copy TOTP";
    ct.onclick = async () => {
      const r = await nativeCall({ op: "totp", secret: it.totp_secret });
      if (r.ok && r.totp) {
        await navigator.clipboard.writeText(r.totp.code);
        showToast(`TOTP ${r.totp.code} (${r.totp.remaining}s) copied`);
      } else {
        showError(r.error || "TOTP failed");
      }
    };
    acts.appendChild(ct);
  }

  card.appendChild(t);
  card.appendChild(s);
  card.appendChild(acts);
  return card;
}

async function render() {
  showError("");
  const stResp = await nativeCall({ op: "status" });
  if (!stResp.ok || !stResp.status) {
    lockBtn.style.display = "none";
    contentEl.innerHTML = `<div class="muted">Cannot reach vaultd: ${stResp.error || "unknown error"}</div>`;
    return;
  }

  const st = stResp.status;
  if (!st.initialized) {
    lockBtn.style.display = "none";
    contentEl.innerHTML = `<div class="muted">Vault is not initialized. Click "Open App" to set your master password.</div>`;
    return;
  }

  if (!st.unlocked) {
    lockBtn.style.display = "none";
    contentEl.innerHTML = "";
    const msg = document.createElement("div");
    msg.className = "muted";
    msg.textContent = "Vault is locked.";
    const pw = document.createElement("input");
    pw.type = "password";
    pw.placeholder = "Master password";
    const btn = document.createElement("button");
    btn.className = "primary";
    btn.textContent = "Unlock";

    const doUnlock = async () => {
      const u = await nativeCall({ op: "unlock", password: pw.value });
      if (!u.ok) {
        showError(u.error || "Invalid password");
        return;
      }
      render();
    };
    btn.onclick = doUnlock;
    pw.onkeydown = (e) => {
      if (e.key === "Enter") doUnlock();
    };

    contentEl.appendChild(msg);
    contentEl.appendChild(pw);
    contentEl.appendChild(btn);
    pw.focus();
    return;
  }

  lockBtn.style.display = "inline-block";
  contentEl.innerHTML = "";

  const tab = await getActiveTab();
  const tabId = tab ? tab.id : 0;
  const tabUrl = tab && tab.url ? tab.url : "";

  if (tabId) {
    const pendResp = await bgCall({ type: "get_pending_save", tabId });
    if (pendResp && pendResp.pending) {
      const p = pendResp.pending;
      const pCard = document.createElement("div");
      pCard.className = "card";
      const pTitle = document.createElement("div");
      pTitle.className = "title";
      pTitle.textContent = `${p.mode === "update" ? "Update" : "Save"} login for ${p.host}?`;
      const pSub = document.createElement("div");
      pSub.className = "sub";
      pSub.textContent = p.username || "(no username)";
      pCard.appendChild(pTitle);
      pCard.appendChild(pSub);
      const acts = document.createElement("div");
      acts.className = "actions";
      const saveB = document.createElement("button");
      saveB.className = "primary";
      saveB.textContent = p.mode === "update" ? "Update" : "Save";
      saveB.onclick = async () => {
        const r = await nativeCall({
          op: "upsert_item",
          item: {
            id: p.existingId || "",
            title: p.title || p.host,
            username: p.username || "",
            password: p.password,
            url: p.origin,
          },
        });
        if (!r.ok) {
          showError(r.error || "Save failed");
          return;
        }
        await bgCall({ type: "clear_pending_save", tabId });
        showToast("Saved to LocalVault");
        render();
      };
      const disB = document.createElement("button");
      disB.textContent = "Dismiss";
      disB.onclick = async () => {
        await bgCall({ type: "clear_pending_save", tabId });
        render();
      };
      acts.appendChild(saveB);
      acts.appendChild(disB);
      pCard.appendChild(acts);
      contentEl.appendChild(pCard);
    }
  }

  if (tabUrl.startsWith("http://") || tabUrl.startsWith("https://")) {
    const hdr = document.createElement("div");
    hdr.className = "sec-title";
    hdr.textContent = "Matching this site";
    contentEl.appendChild(hdr);

    const matchResp = await nativeCall({ op: "lookup_url", url: tabUrl });
    const matches = (matchResp.ok && matchResp.items) ? matchResp.items : [];
    if (matches.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "No matching logins for this site.";
      contentEl.appendChild(empty);
    } else {
      for (const it of matches) {
        contentEl.appendChild(makeItemCard(it, tabId, true));
      }
    }
  }

  const hdr2 = document.createElement("div");
  hdr2.className = "sec-title";
  hdr2.textContent = `All vault items (${st.item_count})`;
  contentEl.appendChild(hdr2);

  const search = document.createElement("input");
  search.placeholder = "Search vault...";
  contentEl.appendChild(search);

  const listWrap = document.createElement("div");
  contentEl.appendChild(listWrap);

  const loadList = async () => {
    const r = await nativeCall({ op: "list_items", query: search.value.trim() });
    listWrap.innerHTML = "";
    const items = (r.ok && r.items) ? r.items.slice(0, 8) : [];
    for (const it of items) {
      listWrap.appendChild(makeItemCard(it, tabId, false));
    }
  };
  search.oninput = loadList;
  await loadList();

  const genBtn = document.createElement("button");
  genBtn.textContent = "Generate & Copy Password";
  genBtn.style.width = "100%";
  genBtn.style.marginTop = "6px";
  genBtn.onclick = async () => {
    const g = await nativeCall({ op: "generate_password", length: 20 });
    if (g.ok && g.password) {
      await navigator.clipboard.writeText(g.password);
      showToast("Generated password copied");
    }
  };
  contentEl.appendChild(genBtn);
}

render();
