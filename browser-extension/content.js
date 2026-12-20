(() => {
  if (window.__localvaultInjected) return;
  window.__localvaultInjected = true;

  const boundInputs = new WeakSet();
  const boundForms = new WeakSet();
  const boundButtons = new WeakSet();
  let hostEl = null;
  let shadow = null;
  let dropdownEl = null;
  let bannerEl = null;
  let activePair = null; // { userInput, pwInput }

  function nativeCall(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "native", payload }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false, error: "No response" });
        });
      } catch (err) {
        resolve({ ok: false, error: String(err) });
      }
    });
  }

  function bgCall(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false });
        });
      } catch (err) {
        resolve({ ok: false, error: String(err) });
      }
    });
  }

  function ensureShadow() {
    if (hostEl && document.documentElement.contains(hostEl)) return;
    hostEl = document.createElement("div");
    hostEl.id = "localvault-ext-root";
    hostEl.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;";
    shadow = hostEl.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = `
      * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
      .lv-badge {
        position: fixed; pointer-events: auto; cursor: pointer;
        width: 22px; height: 22px; border-radius: 6px;
        background: #1e66f5; color: #fff; border: 1px solid rgba(255,255,255,0.25);
        display: flex; align-items: center; justify-content: center;
        font-size: 10px; font-weight: 700; letter-spacing: 0.3px;
        box-shadow: 0 2px 6px rgba(0,0,0,0.22); user-select: none;
      }
      .lv-badge:hover { background: #1754cc; }
      .lv-dropdown {
        position: fixed; pointer-events: auto; min-width: 260px; max-width: 340px;
        background: #1e1e2e; color: #cdd6f4; border: 1px solid #45475a;
        border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,0.45);
        padding: 8px; font-size: 13px;
      }
      .lv-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 4px 6px 8px; border-bottom: 1px solid #313244; margin-bottom: 6px;
        font-weight: 600; font-size: 12px; color: #89b4fa;
      }
      .lv-item {
        padding: 8px 10px; border-radius: 7px; cursor: pointer;
        display: flex; flex-direction: column; gap: 2px;
      }
      .lv-item:hover { background: #313244; }
      .lv-item-title { font-weight: 600; color: #cdd6f4; }
      .lv-item-user { font-size: 12px; color: #a6adc8; }
      .lv-muted { padding: 8px 6px; color: #a6adc8; font-size: 12px; }
      .lv-input {
        width: 100%; padding: 7px 9px; border-radius: 6px;
        border: 1px solid #45475a; background: #11111b; color: #cdd6f4;
        font-size: 13px; margin: 4px 0 8px; outline: none;
      }
      .lv-input:focus { border-color: #89b4fa; }
      .lv-row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 6px; }
      .lv-btn {
        padding: 6px 12px; border-radius: 6px; border: none; cursor: pointer;
        font-size: 12px; font-weight: 600;
      }
      .lv-btn-primary { background: #1e66f5; color: #fff; }
      .lv-btn-primary:hover { background: #1754cc; }
      .lv-btn-secondary { background: #313244; color: #cdd6f4; }
      .lv-btn-secondary:hover { background: #45475a; }
      .lv-err { color: #f38ba8; font-size: 12px; margin-bottom: 6px; }
      .lv-ok { color: #a6e3a1; font-size: 12px; font-weight: 600; padding: 6px 0; }
      .lv-banner {
        position: fixed; top: 16px; right: 16px; width: 330px;
        pointer-events: auto; background: #1e1e2e; color: #cdd6f4;
        border: 1px solid #45475a; border-radius: 12px;
        box-shadow: 0 12px 36px rgba(0,0,0,0.5); padding: 14px; font-size: 13px;
      }
      .lv-label { font-size: 11px; color: #a6adc8; margin-top: 4px; display: block; }
    `;
    shadow.appendChild(style);
    document.documentElement.appendChild(hostEl);
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 10 && r.height > 10;
  }

  function setNativeValue(el, value) {
    if (!el) return;
    const proto = Object.getPrototypeOf(el);
    const desc = Object.getOwnPropertyDescriptor(proto, "value") ||
                 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (desc && desc.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function autofillPair(pair, username, password) {
    if (pair.userInput && username !== undefined) {
      pair.userInput.focus();
      setNativeValue(pair.userInput, username);
    }
    if (pair.pwInput && password !== undefined) {
      pair.pwInput.focus();
      setNativeValue(pair.pwInput, password);
    }
    closeDropdown();
  }

  function findUsernameInput(pwInput) {
    const scope = pwInput.form || pwInput.closest("div, section, main") || document;
    const candidates = Array.from(scope.querySelectorAll("input")).filter((inp) => {
      if (inp === pwInput || !isVisible(inp)) return false;
      const t = (inp.type || "text").toLowerCase();
      return t === "text" || t === "email" || t === "tel" || t === "";
    });
    if (candidates.length === 0) {
      return scope.querySelector('input[autocomplete*="username"], input[name*="user" i], input[name*="email" i]');
    }

    const score = (inp) => {
      const ac = (inp.autocomplete || "").toLowerCase();
      const nm = ((inp.name || "") + " " + (inp.id || "") + " " + (inp.placeholder || "")).toLowerCase();
      let s = 0;
      if (ac.includes("username") || ac === "email") s += 10;
      if ((inp.type || "").toLowerCase() === "email") s += 8;
      if (/user|email|login|account|ident|uid/.test(nm)) s += 6;
      return s;
    };

    // Prefer candidates appearing before pwInput in DOM order
    let best = null;
    let bestScore = -1;
    for (const c of candidates) {
      const pos = c.compareDocumentPosition(pwInput);
      const before = Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING);
      const sc = score(c) + (before ? 2 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        best = c;
      }
    }
    return best;
  }

  function closeDropdown() {
    if (dropdownEl) {
      dropdownEl.remove();
      dropdownEl = null;
    }
  }

  async function openDropdown(anchorInput, pair) {
    ensureShadow();
    closeDropdown();
    activePair = pair;

    const rect = anchorInput.getBoundingClientRect();
    dropdownEl = document.createElement("div");
    dropdownEl.className = "lv-dropdown";
    const top = Math.min(window.innerHeight - 240, rect.bottom + 4);
    const left = Math.max(8, Math.min(window.innerWidth - 280, rect.left));
    dropdownEl.style.top = `${top}px`;
    dropdownEl.style.left = `${left}px`;

    const hdr = document.createElement("div");
    hdr.className = "lv-header";
    hdr.textContent = "LocalVault";
    const closeBtn = document.createElement("span");
    closeBtn.textContent = "✕";
    closeBtn.style.cursor = "pointer";
    closeBtn.onclick = closeDropdown;
    hdr.appendChild(closeBtn);
    dropdownEl.appendChild(hdr);

    const statusMsg = document.createElement("div");
    statusMsg.className = "lv-muted";
    statusMsg.textContent = "Checking vault...";
    dropdownEl.appendChild(statusMsg);
    shadow.appendChild(dropdownEl);

    await populateDropdown(pair);
  }

  async function populateDropdown(pair) {
    if (!dropdownEl) return;
    const hdr = dropdownEl.firstChild;
    dropdownEl.innerHTML = "";
    dropdownEl.appendChild(hdr);

    const resp = await nativeCall({ op: "lookup_url", url: window.location.href });
    if (resp.ok) {
      const items = resp.items || [];
      if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "lv-muted";
        empty.textContent = `No saved logins for ${window.location.hostname}`;
        dropdownEl.appendChild(empty);
        return;
      }
      for (const it of items) {
        const row = document.createElement("div");
        row.className = "lv-item";
        const t = document.createElement("div");
        t.className = "lv-item-title";
        t.textContent = it.title || window.location.hostname;
        const u = document.createElement("div");
        u.className = "lv-item-user";
        u.textContent = it.username || "(no username)";
        row.appendChild(t);
        row.appendChild(u);
        row.onclick = () => autofillPair(pair, it.username || "", it.password || "");
        dropdownEl.appendChild(row);
      }
      return;
    }

    const errText = resp.error || "Cannot connect to LocalVault";
    if (errText.toLowerCase().includes("locked")) {
      const msg = document.createElement("div");
      msg.className = "lv-muted";
      msg.textContent = "Vault is locked. Enter master password:";
      const pw = document.createElement("input");
      pw.type = "password";
      pw.className = "lv-input";
      pw.placeholder = "Master password";
      const errEl = document.createElement("div");
      errEl.className = "lv-err";
      errEl.style.display = "none";

      const row = document.createElement("div");
      row.className = "lv-row";
      const uiBtn = document.createElement("button");
      uiBtn.type = "button";
      uiBtn.className = "lv-btn lv-btn-secondary";
      uiBtn.textContent = "Open App";
      uiBtn.onclick = () => nativeCall({ op: "launch_ui" });

      const unlockBtn = document.createElement("button");
      unlockBtn.type = "button";
      unlockBtn.className = "lv-btn lv-btn-primary";
      unlockBtn.textContent = "Unlock";

      const doUnlock = async () => {
        const uResp = await nativeCall({ op: "unlock", password: pw.value });
        if (!uResp.ok) {
          errEl.textContent = uResp.error || "Unlock failed";
          errEl.style.display = "block";
          return;
        }
        await populateDropdown(pair);
      };
      unlockBtn.onclick = doUnlock;
      pw.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          doUnlock();
        }
      };

      row.appendChild(uiBtn);
      row.appendChild(unlockBtn);
      dropdownEl.appendChild(msg);
      dropdownEl.appendChild(pw);
      dropdownEl.appendChild(errEl);
      dropdownEl.appendChild(row);
      setTimeout(() => pw.focus(), 20);
    } else {
      const errEl = document.createElement("div");
      errEl.className = "lv-err";
      errEl.textContent = errText;
      dropdownEl.appendChild(errEl);
    }
  }

  function attachBadge(inputEl, pair) {
    if (boundInputs.has(inputEl)) return;
    boundInputs.add(inputEl);

    ensureShadow();
    const badge = document.createElement("div");
    badge.className = "lv-badge";
    badge.textContent = "LV";
    badge.title = "Autofill with LocalVault";

    const positionBadge = () => {
      if (!isVisible(inputEl)) {
        badge.style.display = "none";
        return;
      }
      const r = inputEl.getBoundingClientRect();
      badge.style.display = "flex";
      badge.style.top = `${Math.round(r.top + (r.height - 22) / 2)}px`;
      badge.style.left = `${Math.round(r.right - 26)}px`;
    };

    badge.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openDropdown(inputEl, pair);
    });

    shadow.appendChild(badge);
    positionBadge();
    window.addEventListener("scroll", positionBadge, true);
    window.addEventListener("resize", positionBadge);
  }

  function closeBanner() {
    if (bannerEl) {
      bannerEl.remove();
      bannerEl = null;
    }
  }

  function showSaveBanner(pending) {
    ensureShadow();
    closeBanner();

    bannerEl = document.createElement("div");
    bannerEl.className = "lv-banner";

    const hdr = document.createElement("div");
    hdr.className = "lv-header";
    hdr.textContent = pending.mode === "update"
      ? `Update password for ${pending.host}?`
      : `Save login for ${pending.host}?`;
    bannerEl.appendChild(hdr);

    const lblTitle = document.createElement("label");
    lblTitle.className = "lv-label";
    lblTitle.textContent = "Title";
    const inTitle = document.createElement("input");
    inTitle.className = "lv-input";
    inTitle.value = pending.title || pending.host;

    const lblUser = document.createElement("label");
    lblUser.className = "lv-label";
    lblUser.textContent = "Username";
    const inUser = document.createElement("input");
    inUser.className = "lv-input";
    inUser.value = pending.username || "";

    const errEl = document.createElement("div");
    errEl.className = "lv-err";
    errEl.style.display = "none";

    const unlockWrap = document.createElement("div");
    unlockWrap.style.display = "none";
    const lblMaster = document.createElement("label");
    lblMaster.className = "lv-label";
    lblMaster.textContent = "Master password (vault is locked)";
    const inMaster = document.createElement("input");
    inMaster.type = "password";
    inMaster.className = "lv-input";
    inMaster.placeholder = "Enter master password";
    unlockWrap.appendChild(lblMaster);
    unlockWrap.appendChild(inMaster);

    const row = document.createElement("div");
    row.className = "lv-row";
    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "lv-btn lv-btn-secondary";
    dismissBtn.textContent = "Dismiss";
    dismissBtn.onclick = async () => {
      await bgCall({ type: "clear_pending_save" });
      closeBanner();
    };

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "lv-btn lv-btn-primary";
    saveBtn.textContent = pending.mode === "update" ? "Update" : "Save";

    saveBtn.onclick = async () => {
      errEl.style.display = "none";
      if (unlockWrap.style.display === "block" && inMaster.value) {
        const uResp = await nativeCall({ op: "unlock", password: inMaster.value });
        if (!uResp.ok) {
          errEl.textContent = uResp.error || "Unlock failed";
          errEl.style.display = "block";
          return;
        }
      }

      const item = {
        id: pending.existingId || "",
        title: inTitle.value.trim() || pending.host,
        username: inUser.value.trim(),
        password: pending.password,
        url: pending.origin,
      };
      const resp = await nativeCall({ op: "upsert_item", item });
      if (!resp.ok) {
        if ((resp.error || "").toLowerCase().includes("locked")) {
          unlockWrap.style.display = "block";
          inMaster.focus();
          return;
        }
        errEl.textContent = resp.error || "Save failed";
        errEl.style.display = "block";
        return;
      }

      await bgCall({ type: "clear_pending_save" });
      bannerEl.innerHTML = `<div class="lv-ok">Saved to LocalVault</div>`;
      setTimeout(closeBanner, 1500);
    };

    row.appendChild(dismissBtn);
    row.appendChild(saveBtn);
    bannerEl.appendChild(lblTitle);
    bannerEl.appendChild(inTitle);
    bannerEl.appendChild(lblUser);
    bannerEl.appendChild(inUser);
    bannerEl.appendChild(unlockWrap);
    bannerEl.appendChild(errEl);
    bannerEl.appendChild(row);
    shadow.appendChild(bannerEl);
  }

  function sameSiteHost(a, b) {
    if (!a || !b) return false;
    const ha = a.toLowerCase();
    const hb = b.toLowerCase();
    if (ha === hb) return true;
    if (hb.endsWith("." + ha) || ha.endsWith("." + hb)) return true;
    const pa = ha.split(".");
    const pb = hb.split(".");
    return pa.length >= 2 && pb.length >= 2 && pa.slice(-2).join(".") === pb.slice(-2).join(".");
  }

  function isToggleBtn(btn) {
    const label = ((btn.getAttribute("aria-label") || "") + " " + (btn.title || "")).toLowerCase();
    return btn.type === "reset" || /show|hide|toggle|visibility|reveal|eye/.test(label);
  }

  async function handleCredentialCapture(pair) {
    const pw = pair.pwInput ? pair.pwInput.value : "";
    if (!pw) return;
    const username = pair.userInput ? (pair.userInput.value || "").trim() : "";
    const host = window.location.hostname;
    const origin = window.location.origin;

    const res = await bgCall({
      type: "capture_credential",
      data: { title: host, host, origin, url: window.location.href, username, password: pw },
    });
    if (res && res.pending) {
      showSaveBanner(res.pending);
    }
  }

  function scanForms() {
    const pwInputs = Array.from(document.querySelectorAll('input[type="password"]'));
    for (const pwInput of pwInputs) {
      if (!isVisible(pwInput)) continue;
      const userInput = findUsernameInput(pwInput);
      const pair = { userInput, pwInput };

      attachBadge(pwInput, pair);
      if (userInput) {
        attachBadge(userInput, pair);
      }

      const form = pwInput.form;
      if (form && !boundForms.has(form)) {
        boundForms.add(form);
        form.addEventListener("submit", () => {
          handleCredentialCapture(pair);
        }, true);
      } else if (!form) {
        if (!boundForms.has(pwInput)) {
          boundForms.add(pwInput);
          pwInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") handleCredentialCapture(pair);
          }, true);
        }
        const container = pwInput.closest("form, main, section") || document;
        const btns = container.querySelectorAll('button, input[type="submit"]');
        btns.forEach((b) => {
          if (boundButtons.has(b) || isToggleBtn(b)) return;
          boundButtons.add(b);
          b.addEventListener("click", () => handleCredentialCapture(pair), true);
        });
      }
    }
  }

  document.addEventListener("mousedown", (e) => {
    if (!dropdownEl) return;
    if (e.target === hostEl) return;
    closeDropdown();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "autofill_from_popup") {
      if (activePair) {
        autofillPair(activePair, msg.username, msg.password);
        sendResponse({ ok: true });
        return;
      }
      const pw = Array.from(document.querySelectorAll('input[type="password"]')).find(isVisible);
      if (pw) {
        const user = findUsernameInput(pw);
        autofillPair({ userInput: user, pwInput: pw }, msg.username, msg.password);
        sendResponse({ ok: true });
        return;
      }
      sendResponse({ ok: false, error: "No login form found on page" });
    }
  });

  // Check if a form submission just redirected here with a pending save
  (async () => {
    const res = await bgCall({ type: "get_pending_save" });
    if (res && res.pending && (res.pending.origin === window.location.origin || sameSiteHost(res.pending.host, window.location.hostname))) {
      showSaveBanner(res.pending);
    }
  })();

  scanForms();
  let timer = null;
  const obs = new MutationObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(scanForms, 300);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
})();
