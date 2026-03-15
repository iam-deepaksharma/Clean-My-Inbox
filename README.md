# Gmail Inbox Cleaner — Chrome Extension

An AI-powered Chrome extension to scan, identify, and bulk-delete marketing emails from your Gmail inbox.

---

## 📁 File Structure

```
gmail-cleaner-extension/
├── manifest.json       # Extension config & permissions
├── background.js       # Service worker: OAuth + Gmail API calls
├── popup.html          # Extension popup UI
├── popup.css           # Styling
├── popup.js            # UI logic
├── icons/              # Extension icons (you need to add these)
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## 🚀 Setup Instructions

### Step 1 — Create a Google Cloud Project

1. Go to https://console.cloud.google.com/
2. Create a new project (e.g. "Gmail Cleaner")
3. Go to **APIs & Services → Library**
4. Enable **Gmail API**

### Step 2 — Configure OAuth Consent Screen

1. Go to **APIs & Services → OAuth consent screen**
2. Choose **External**, fill in app name and your email
3. Add scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/gmail.modify`
4. Add your Gmail address as a **Test User**

### Step 3 — Create OAuth Credentials

1. Go to **APIs & Services → Credentials**
2. Click **Create Credentials → OAuth client ID**
3. Choose **Chrome Extension**
4. Enter your extension ID (see Step 5 for how to get this)
5. Copy the **Client ID**

### Step 4 — Update manifest.json

Replace `YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com` in `manifest.json`:

```json
"oauth2": {
  "client_id": "YOUR_ACTUAL_CLIENT_ID.apps.googleusercontent.com",
  ...
}
```

### Step 5 — Add Icons

Create or download 3 PNG icons and place them in an `icons/` folder:
- `icon16.png` (16×16)
- `icon48.png` (48×48)  
- `icon128.png` (128×128)

You can use any email/inbox icon. Free options: https://icons8.com or https://flaticon.com

### Step 6 — Load in Chrome

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer Mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `gmail-cleaner-extension/` folder
5. Note the **Extension ID** shown — use this in Step 3

---

## ✨ Features

- **Sign in with Google** — secure OAuth 2.0 flow
- **Scan inbox** — finds up to 2,000 promotional/marketing emails
- **Grouped by sender** — see which senders spam you most
- **Select & delete** — choose senders to trash or permanently delete
- **Unsubscribe badge** — highlights senders with unsubscribe links
- **Safe confirmation modal** — prevents accidental deletion

---

## 🔒 Privacy

- All data stays in your browser — nothing is sent to any external server
- Only requests Gmail `readonly` + `modify` scopes (no delete of other data)
- OAuth tokens are managed by Chrome's identity API

---

## 🛠 Troubleshooting

| Issue | Fix |
|-------|-----|
| "Sign-in failed" | Make sure your Client ID is correct in manifest.json |
| "AUTH_EXPIRED" | Sign out and sign back in |
| No emails found | Try re-scanning; check Gmail has a Promotions tab |
| Extension not loading | Check for errors in chrome://extensions/ |
