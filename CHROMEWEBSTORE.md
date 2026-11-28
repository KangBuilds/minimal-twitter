# Chrome Web Store privacy practices

- **Single purpose** — Customize the appearance of X / Twitter according to the user's preferences.
- **Storage permission** — Store and retrieve extension preferences in the browser with `chrome.storage.local`.
- **Site access** — Read page elements on `x.com`, `twitter.com`, and `mobile.twitter.com` to apply the user's display settings in the tab.
- **Data handling** — The extension applies settings locally. It sends no X usernames, posts, drafts, reply links, or settings to an external service. Production builds fetch stylesheet text from `raw.githubusercontent.com` without including this data in the requests.
