# Sentinel Vault Browser Extension

A small Chrome/Chromium extension that offers to save passwords to Sentinel when you sign in on websites.

## What it does
- Detects login form submissions / sign-in button clicks that include a password field.
- Shows a **"Save to Sentinel"** prompt on the page.
- Saves the captured login (name, username, password, URL) to the organization vault you unlocked in the extension.

## Setup
1. Start the Sentinel server (`server/` on `http://localhost:4000`) and make sure you have an account + organization.
2. Open `chrome://extensions` (or Edge/Brave equivalent).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this `extension/` folder.
5. Click the Sentinel extension icon:
   - confirm the Server URL (default `http://localhost:4000`)
   - sign in
   - pick an organization and unlock it with the shared password or authenticator code
6. Browse to a site, sign in, and click **Save to Sentinel** when prompted.

## Notes
- The extension saves to the *unlocked* org selected in the popup. Vault unlock sessions expire (15 min) like the web app; unlock again if prompted.
- For local dev the extension allows `http://localhost:4000`. For a deployed server, update the Server URL in the popup and add your API origin to `host_permissions` in `manifest.json`.
- The prompt is intentionally non-silent (you choose when to save). It does not auto-capture without the prompt.
- This is an MVP content-script detector; some complex/SPAs may need the prompt to be triggered by clicking the sign-in button.
