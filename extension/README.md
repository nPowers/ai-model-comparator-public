# AI Comparator — Browser Extension

**Version:** 1.2.2  
**Compatible with:** Chrome, Edge, Brave, and any Chromium-based browser  
**Companion app:** [AI Model Comparator](https://your-domain.com)

---

## What It Does

The AI Comparator extension brings the power of the AI Model Comparator directly into your browser. Highlight any text on any webpage and instantly:

- **Save it to your Prompt Library** — one click to store selected text as a reusable prompt.
- **Compare across AI models** — send the selected text to the Compare page with it pre-filled and ready to run.
- **Rewrite it for a specific AI engine** — use Smart Shaping to rewrite the text optimised for GPT, Claude, Gemini, Grok, and more. Costs 1 credit per rewrite.
- **Right-click shortcut** — highlight text on any page and right-click → "Rewrite Better with AI Comparator" to jump straight to the Selection tab.

---

## Installation

### Option A — Load Unpacked (Developer Mode)

This is the recommended method while the extension is not yet on the Chrome Web Store.

1. **Download the extension ZIP** from the [Releases](https://github.com/your-github-username/ai-model-comparator/releases) page, or clone this repository.
2. **Unzip** the downloaded file. You should have a folder named `extension/` containing `manifest.json`, `popup.html`, `popup.js`, `background.js`, `content.js`, and an `icons/` folder.
3. Open **Chrome** (or Edge/Brave) and navigate to `chrome://extensions`.
4. Enable **Developer mode** using the toggle in the top-right corner.
5. Click **"Load unpacked"** and select the `extension/` folder you unzipped in step 2.
6. The **AI Comparator** icon will appear in your browser toolbar. Pin it for easy access.

### Option B — Drag and Drop the ZIP

1. Open `chrome://extensions` with **Developer mode** enabled.
2. Drag and drop the `.zip` file directly onto the extensions page.

---

## First-Time Setup

1. Click the **AI Comparator** icon in your toolbar.
2. If you are not logged in, click **"Log In"** — you will be redirected to [your-domain.com](https://your-domain.com) to sign in.
3. Once logged in, return to any webpage. The extension is ready to use.

> **Note:** The extension connects to `https://your-domain.com` for all API calls. Make sure you have an active account.

---

## How to Use

### Selection Tab (default)

1. **Highlight any text** on a webpage with your mouse or keyboard.
2. Click the extension icon — the **Selection** tab opens automatically with your highlighted text loaded.
3. Choose an action:
   - **Save to Library** — saves the text as a prompt in your library. Disabled if already saved.
   - **Compare** — opens the Compare page with the text pre-filled.
   - **Copy** — copies the selected text to your clipboard.
   - **Rewrite ✦** — pick a target AI engine from the dropdown, then click to rewrite the text optimised for that model. Costs **1 credit** per rewrite. The result appears below with a list of changes made and options to Copy, Paste to Page, or Compare.

### Right-Click Context Menu

1. Highlight text on any webpage.
2. Right-click → **"Rewrite Better with AI Comparator"**.
3. The extension popup opens on the Selection tab with your text loaded and the rewrite panel ready.

### Prompts Tab

Browse and search your saved Prompt Library directly from the extension popup without leaving the current page.

### History Tab

View your recent comparison runs and jump back to any result.

---

## Permissions Explained

| Permission | Why it is needed |
|---|---|
| `activeTab` | Read the current page's selected text |
| `contextMenus` | Add the right-click "Rewrite Better" menu item |
| `storage` | Remember your last selected text and login state between popup opens |
| `scripting` | Inject the content script to capture text selections |
| `https://your-domain.com/*` | All API calls go to the companion app |

---

## Credits & Pricing

| Action | Cost |
|---|---|
| Save to Library | Free |
| Compare | Uses your normal query credit |
| Rewrite ✦ (Smart Shaping) | **1 credit** per rewrite |

Free-tier users receive a limited number of rewrites per month. Upgrade at [your-domain.com/pricing](https://your-domain.com/pricing).

---

## Updating the Extension

When a new version is released:

1. Download the new ZIP from [Releases](https://github.com/your-github-username/ai-model-comparator/releases).
2. Go to `chrome://extensions`.
3. Click the **Remove** button on the old AI Comparator entry.
4. Load the new version using **"Load unpacked"** or drag-and-drop.

> Chrome Web Store auto-updates will be available once the extension is published there.

---

## Troubleshooting

**The popup shows "Not connected" or API errors**  
Make sure you are logged in at [your-domain.com](https://your-domain.com) and that the site is reachable.

**Selected text does not appear in the popup**  
Some pages (PDFs, browser internal pages like `chrome://`) block content scripts. Try on a regular webpage.

**Rewrite button is disabled**  
The model list is still loading, or you have no credits remaining. Check your credit balance at [your-domain.com/settings](https://your-domain.com/settings).

**"Already Saved" shows on Save to Library**  
The exact text is already in your Prompt Library. Edit the text slightly or view it in the Library tab.

---

## Development

The extension source lives in the `extension/` directory of the main repository:

```
extension/
  manifest.json     ← Extension metadata and permissions
  background.js     ← Service worker: context menu, session storage
  content.js        ← Injected into pages: captures text selections
  popup.html        ← Extension popup UI (tabs: Selection, Prompts, History)
  popup.js          ← All popup logic: API calls, tab switching, rewrite flow
  icons/            ← Extension icons (16, 48, 128 px)
```

To modify and reload:
1. Edit the source files.
2. Go to `chrome://extensions` → find AI Comparator → click the **refresh** (↺) icon.

---

## License

Part of the [AI Model Comparator](https://github.com/your-github-username/ai-model-comparator) project.
