/* AI Comparator Extension — content.js v1.2 */
(function () {
  "use strict";

  // ─── Listen for messages from popup / background ─────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "PASTE_PROMPT" && msg.text) {
      pasteIntoFocusedField(msg.text);
    }
    if (msg.type === "GET_SELECTION") {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : "";
      sendResponse({ text });
    }
  });

  // ─── Track selection changes and notify the extension popup ──────────────
  let lastSelection = "";
  let selectionDebounce = null;

  document.addEventListener("mouseup", () => {
    clearTimeout(selectionDebounce);
    selectionDebounce = setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : "";
      if (text && text !== lastSelection && text.length >= 3) {
        lastSelection = text;
        // Notify the background script so it can relay to the popup if open
        chrome.runtime.sendMessage({
          type: "SELECTION_CHANGED",
          text,
          url: window.location.href,
          title: document.title,
        }).catch(() => { /* popup may not be open */ });
      } else if (!text) {
        lastSelection = "";
      }
    }, 200);
  });

  // Also capture keyboard-based selections (Shift+arrows, Ctrl+A, etc.)
  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || e.key === "a" || e.key === "A") {
      clearTimeout(selectionDebounce);
      selectionDebounce = setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        if (text && text !== lastSelection && text.length >= 3) {
          lastSelection = text;
          chrome.runtime.sendMessage({
            type: "SELECTION_CHANGED",
            text,
            url: window.location.href,
            title: document.title,
          }).catch(() => { /* popup may not be open */ });
        }
      }, 200);
    }
  });

  // ─── Paste helper ─────────────────────────────────────────────────────────
  function pasteIntoFocusedField(text) {
    const el = document.activeElement;
    if (!el) return;
    // Standard input / textarea
    if (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "checkbox" && el.type !== "radio")) {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set
        || Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      if (nativeInputValueSetter) {
        nativeInputValueSetter.call(el, text);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        el.value = text;
      }
      return;
    }
    // contenteditable (ChatGPT, Claude, Gemini, etc.)
    if (el.isContentEditable) {
      el.focus();
      document.execCommand("selectAll", false, null);
      document.execCommand("insertText", false, text);
      return;
    }
    // Fallback: copy to clipboard and notify user
    navigator.clipboard.writeText(text).then(() => {
      showToast("Prompt copied to clipboard — paste it into the text field");
    });
  }

  // ─── Toast helper ─────────────────────────────────────────────────────────
  function showToast(message) {
    const existing = document.getElementById("aic-ext-toast");
    if (existing) existing.remove();
    const toast = document.createElement("div");
    toast.id = "aic-ext-toast";
    toast.textContent = message;
    Object.assign(toast.style, {
      position: "fixed",
      bottom: "24px",
      right: "24px",
      background: "#1e293b",
      color: "#f8fafc",
      padding: "12px 18px",
      borderRadius: "8px",
      fontSize: "14px",
      fontFamily: "system-ui, sans-serif",
      zIndex: "2147483647",
      boxShadow: "0 4px 24px rgba(0,0,0,0.3)",
      transition: "opacity 0.3s",
      opacity: "1",
    });
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 350);
    }, 3000);
  }
})();
