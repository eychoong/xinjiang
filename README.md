# 北疆自驾: Northern Xinjiang road trip

A private website for our trip. It has a relief map with every stop, an elevation profile, driving distances and times, weather, food, hotels, bookings and packing. A group password opens it, edits sync between everyone's phones, and it works offline once it has been opened.

## Two plans

| Plan | Address | Locked content | Saved edits (`trip-data` branch) |
| --- | --- | --- | --- |
| 11 days, northern Xinjiang | `/` | `data/locked.txt` | `trip.txt` |
| 12 days, Ili and Sayram Lake | `/ili/` | `data/locked-ili.txt` | `trip-ili.txt` |

Both use the same password and GitHub key. Edits in one never change the other. To add another plan, copy the `ili` folder, change `data-plan` in its `index.html`, and add its content and road files. After re-locking with a new password, turn on syncing from both pages.

## For the group

1. Open the site and enter the group password once per phone.
2. Press **Edit** to change the plan. Changes sync to everyone within about 15 seconds while the site is open. Offline edits sync later.
3. **Undo** takes back your own last change and leaves other people's changes alone.

## For the owner

- **Turn on syncing** (once): Share > Turn on syncing. It asks for a fine-grained GitHub token limited to this repository, with Contents set to Read and write. Tokens last up to 366 days. Replace one under Share > Replace GitHub key.
- **Change the password:** Share > Change password. Phones that are already open stay open.
- **Shut out a phone that was already open:** delete the token on GitHub, run `node tools/lock.mjs new` with a new password (after `open` with the old one), commit, then turn on syncing again from a phone that has the latest plan.

## How it is protected

The itinerary, places and guide are in `data/locked.txt`, encrypted with AES-256-GCM. The key is in `lock.json`, itself encrypted with the group password (PBKDF2, 600,000 rounds). Edits are stored encrypted in `trip.txt` on the `trip-data` branch. These files are public, so the protection is only as strong as the password: use a long one. Anyone with the password can also use the stored token to change this repository.

Road, climate and terrain data and the site's code are not encrypted.

## Files

| File | What it holds |
| --- | --- |
| `data/locked*.txt`, `lock.json` | The locked trip content and its key |
| `data/roads*.js`, `data/climate.js`, `data/relief.js` | Road network, typical weather, map bounds |
| `lock.js` | Password screen, encryption and storage |
| `app.js`, `style.css` | The site itself |
| `fresh.js` | Replaces outdated saved scripts on phones that open a newer plan for the first time |
| `tools/lock.mjs` | Opens and closes the locked content for editing on a computer |

There is no build step. Opening `index.html` straight from disk does not work; serve the folder instead, for example with `python3 -m http.server`.

Prices, opening hours and road rules come from 2026 reports. Check them again before the 2027 season.

## Credits

Roads and places © OpenStreetMap contributors (ODbL) and Overture Maps Foundation. Terrain: Mapzen terrain tiles on AWS. Climate: NOAA GHCN-Daily. Forecast: Open-Meteo. Map library: Leaflet. Typeface: Overpass.
