<p align="center">
  <img src="logo.png" alt="JellyTags Logo" width="150" />
</p>

# JellyTags
JellyTags is a lightweight, responsive web application for managing tags within your Jellyfin media library. Easily select multiple movies, shows, collections or home videos and batch-apply tags.

![Screenshot](docs/screenshot.png)

> [!WARNING]
> **Early Version & Disclaimer**
> 
> This is an early-stage release. While it has been thoroughly tested, this application modifies your media metadata. We strongly recommend creating a backup of your Jellyfin database before use. Use it at your own risk.

## Features
- **Batch Editing:** Select multiple media items and apply tags to all of them at once.
- **Tag Suggestions:** View existing tags across your selection and easily propose new or current ones.
- **Responsive Design:** A mobile-friendly sliding sidebar allows you to manage tags on the go.
- **Sorting & Filtering:** Find specific media quickly using the built-in search bar and sorting dropdown.
- **Folder Filter:** Narrow the grid to a library subfolder (e.g. one folder per genre) and everything below it, then move up through the breadcrumb or down through the subfolder chips.
- **Tag Filtering:** Filter the grid by tag, either to items that have a tag or to items missing it, useful for finding what still needs tagging.
- **Merge & Rename:** Fold several tags or genres into one on the selected items, the current view or every movie and series JellyTags lists (e.g. `70s` and `1972` into `1970s`), into an existing value or a new one. Renaming is the single-value case. Choose the scope in the dialog: selected items, current view (library dropdown and filters included) or all libraries. Open it from the tag filter panel or the editor sidebar; it previews every affected item before saving.
- **Undo:** An Undo button appears in the header after an Apply or a Merge/Rename and reverts that last action. It undoes only the changes the action made, so edits made in Jellyfin in the meantime are kept. Only the last action can be undone, and it is forgotten when the page reloads.

> [!NOTE]
> Merging only rewrites the values stored on each item. Tags and genres that come from metadata providers (TMDB and similar) or NFO files are added again the next time Jellyfin refreshes that item's metadata, unless that field is locked on the item in Jellyfin's metadata editor.

## Requirements
- A [Jellyfin](https://jellyfin.org/) server.
- An API Token from your Jellyfin server with **Administrator** privileges (needed to fetch the admin user's library context and update items).

## Running via Docker (Recommended)
You can easily spin up the JellyTags interface using Docker and Docker Compose. `VITE_JELLYFIN_URL` and `VITE_JELLYFIN_TOKEN` are only used server-side, by nginx's reverse proxy under `/jellyfin`: the browser talks to that same-origin path and never sees the Jellyfin URL or token.

> [!WARNING]
> Anyone who can reach JellyTags' port gets full **admin** access to your Jellyfin server through `/jellyfin`, without needing any credential of their own: the proxy injects the token for them. Don't expose this port beyond a network you trust.

### 1. Create a `docker-compose.yml`
Create a `docker-compose.yml` file anywhere on your server, or clone this repository and modify the existing one.

```yaml
services:
  jellytags:
    image: christt105/jellytags:latest
    container_name: jellytags
    restart: unless-stopped
    ports:
      - "8181:80"
    environment:
      - VITE_JELLYFIN_URL=http://your-jellyfin-server-ip:8096
      - VITE_JELLYFIN_TOKEN=your_admin_api_token
```

### 2. Start the container
Run the following command:
```bash
docker-compose up -d
```
Access the interface at `http://localhost:8181`.

### Jellyfin URL
`VITE_JELLYFIN_URL` is the address of Jellyfin as seen from the JellyTags container. All of these work:

| Setup | Example |
| --- | --- |
| IP address and port | `http://192.168.1.10:8096` |
| Container name (same Docker network) | `http://jellyfin:8096` |
| Base URL set in Jellyfin | `http://192.168.1.10:8096/jellyfin` |
| HTTPS behind a reverse proxy | `https://jellyfin.example.com` |
| Name from `extra_hosts` | `http://host.docker.internal:8096` |

Short names that depend on a DNS search domain are not supported. Use the full name or the IP address.

### Connection problems
If the page shows **Connection Failed**, the text below it says what failed:

- **401:** Jellyfin rejected the token. Create a new API key in Jellyfin (Dashboard > API Keys) and update `VITE_JELLYFIN_TOKEN`.
- **403 or "Something other than Jellyfin answered":** the URL does not point to Jellyfin itself. Check the base URL and any login page or reverse proxy in front of it.
- **500, 502 or 504:** the container cannot reach Jellyfin. `docker logs jellytags` shows the reason.
- **503:** Jellyfin is still starting. Wait a moment and reload.

The browser console has the full error. After changing a variable, run `docker-compose up -d` again. Remove your token before sharing logs or configuration.

## Installation (Local Development)

### 1. Clone the repository
```bash
git clone https://github.com/christt105/jellytags.git
cd jellytags
```

### 2. Install dependencies
```bash
npm install
```

### 3. Environment Variables
To run JellyTags locally, create a `.env` file at the root of the project:
```env
VITE_JELLYFIN_URL=http://localhost:8096
VITE_JELLYFIN_TOKEN=your_admin_api_token
```
These are only read by Vite's dev proxy (`server.proxy` in `vite.config.ts`), which mirrors the production nginx reverse proxy: the app itself calls the relative `/jellyfin` path and never reads either value directly.

### 4. Start the Development Server
```bash
npm run dev
```

### 5. Demo Mode (no Jellyfin needed)
```bash
npm run dev:demo
```
Starts the app against a built-in fake library (400 movies, 80 series, 12 collections and about 700 distinct tags, with generated SVG posters) so the UI can be tried without a Jellyfin server or a `.env` file. Edits are kept in memory and reset on reload. Demo mode is a Vite mode, not an environment variable: it can only be started with `npm run dev:demo`, and the demo code is not part of `npm run build`.

## Support / Sponsor
If you found this tool useful, consider buying me a coffee!

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/christt105)
