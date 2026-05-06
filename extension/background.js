/* AI Comparator Extension — background.js v1.3.0 */
const API_BASE = "https://your-domain.com";

// ─── Context menu setup ───────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "save-to-library",
    title: "Save to AI Comparator Library",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: "open-in-comparator",
    title: "Compare in AI Comparator",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: "rewrite-better",
    title: "Rewrite Better with AI Comparator",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: "classify-selection",
    title: "Classify & Save with AI Comparator",
    contexts: ["selection"],
  });
  chrome.contextMenus.create({
    id: "test-as-skill",
    title: "Test as Skill in AI Comparator",
    contexts: ["selection"],
  });
});

// ─── Context menu click handler ───────────────────────────────────────────────
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const selectedText = info.selectionText?.trim();
  if (!selectedText) return;

  if (info.menuItemId === "save-to-library") {
    try {
      const res = await fetch(`${API_BASE}/api/trpc/promptLibrary.savePromptToLibrary`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "x-aic-extension": "1" },
        body: JSON.stringify({ json: { promptText: selectedText, results: [] } }),
      });
      const data = await res.json();
      if (data?.result?.data?.json?.id || data?.result?.data?.id) {
        chrome.action.setBadgeText({ text: "\u2713" });
        chrome.action.setBadgeBackgroundColor({ color: "#065f46" });
        setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2000);
      }
    } catch (e) {
      console.error("[AIC Extension] Save to library failed:", e);
    }
  }

  if (info.menuItemId === "open-in-comparator") {
    const encoded = encodeURIComponent(selectedText);
    chrome.tabs.create({ url: `${API_BASE}/compare?prompt=${encoded}` });
  }

  if (info.menuItemId === "rewrite-better") {
    await chrome.storage.session.set({
      pendingSelection: {
        text: selectedText,
        source: tab?.title || tab?.url || "",
        ts: Date.now(),
      },
    });
    const encoded = encodeURIComponent(selectedText);
    chrome.tabs.create({ url: `${API_BASE}/rewrite?text=${encoded}` });
  }

  if (info.menuItemId === "classify-selection") {
    // Store selection and open popup on skills tab
    await chrome.storage.session.set({
      pendingClassify: {
        text: selectedText,
        source: tab?.title || tab?.url || "",
        ts: Date.now(),
      },
    });
    // Open app in skills tab with classify mode
    chrome.tabs.create({ url: `${API_BASE}/skills?classify=1&text=${encodeURIComponent(selectedText)}` });
  }

  if (info.menuItemId === "test-as-skill") {
    const encoded = encodeURIComponent(selectedText);
    chrome.tabs.create({ url: `${API_BASE}/compare?mode=skill-test&skillText=${encoded}&skillTitle=Selection` });
  }
});

// ─── Keyboard command handler ─────────────────────────────────────────────────
chrome.commands.onCommand.addListener(async (command) => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (command === "save-selection") {
    // Get selection from active tab and save to library
    if (!activeTab?.id) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId: activeTab.id }, files: ["content.js"] });
    } catch { /* already injected */ }
    chrome.tabs.sendMessage(activeTab.id, { type: "GET_SELECTION" }, async (resp) => {
      if (chrome.runtime.lastError || !resp?.text) {
        chrome.action.setBadgeText({ text: "?" });
        chrome.action.setBadgeBackgroundColor({ color: "#7c3aed" });
        setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2000);
        return;
      }
      try {
        await fetch(`${API_BASE}/api/trpc/promptLibrary.savePromptToLibrary`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "x-aic-extension": "1" },
          body: JSON.stringify({ json: { promptText: resp.text, results: [] } }),
        });
        chrome.action.setBadgeText({ text: "\u2713" });
        chrome.action.setBadgeBackgroundColor({ color: "#065f46" });
        setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2000);
      } catch {
        chrome.action.setBadgeText({ text: "!" });
        chrome.action.setBadgeBackgroundColor({ color: "#ef4444" });
        setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2000);
      }
    });
  }

  if (command === "compare-selection") {
    if (!activeTab?.id) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId: activeTab.id }, files: ["content.js"] });
    } catch { /* already injected */ }
    chrome.tabs.sendMessage(activeTab.id, { type: "GET_SELECTION" }, (resp) => {
      if (chrome.runtime.lastError || !resp?.text) return;
      chrome.tabs.create({ url: `${API_BASE}/compare?prompt=${encodeURIComponent(resp.text)}` });
    });
  }

  if (command === "paste-classify") {
    // Read clipboard and open skills tab with classify pre-filled
    try {
      // We can't read clipboard in background; open the popup instead
      // Store a flag so popup knows to focus the classify textarea
      await chrome.storage.session.set({ openClassify: true });
      // The popup will pick this up on open
    } catch { /* ignore */ }
  }
});

// ─── Message relay from content script / popup ────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "SELECTION_CHANGED") {
    chrome.storage.session.set({
      pendingSelection: {
        text: msg.text,
        source: msg.title || msg.url || "",
        ts: Date.now(),
      },
    }).catch(() => {});
    chrome.runtime.sendMessage(msg).catch(() => {});
    return false;
  }

  if (msg.type === "API_CALL") {
    handleApiCall(msg).then(sendResponse).catch((err) => {
      sendResponse({ error: err.message || "Unknown error" });
    });
    return true; // async
  }
});

// ─── Generic API call helper ──────────────────────────────────────────────────
async function handleApiCall({ procedure, input, method }) {
  const isQuery = method === "query";
  const url = `${API_BASE}/api/trpc/${procedure}${
    isQuery ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""
  }`;
  const fetchOpts = {
    method: isQuery ? "GET" : "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-aic-extension": "1" },
  };
  if (!isQuery && input !== undefined) {
    fetchOpts.body = JSON.stringify({ json: input });
  }
  const res = await fetch(url, fetchOpts);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (data?.result?.data !== undefined) {
    return data.result.data.json ?? data.result.data;
  }
  if (Array.isArray(data) && data[0]?.message) {
    throw new Error(data[0].message);
  }
  return data;
}
