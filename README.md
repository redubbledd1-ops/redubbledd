# redubbledd.com

Source code of [redubbledd.com](https://redubbledd.com): my personal website showcasing the projects and websites I've built, with classic Flash games (via Ruffle) and a hidden command console.

## Features

- **Portfolio**: projects, websites and apps, each on its own page with a nested menu
- **Flash games**: classic `.swf` games running in the browser through [Ruffle](https://ruffle.rs)
- **Hidden command console**: press the backtick key (`` ` ``) to open it (`help` lists the commands)
- **Built-in page editor**: a visual editor ([GrapesJS](https://grapesjs.com) + [Quill](https://quilljs.com)) to edit pages and the menu in the browser, with automatic rotating backups and conflict detection
- **Animated background** with tsParticles, plus an interactive stickman
- **No build step, no runtime dependencies**: plain Node.js server and vanilla ES modules

## Project structure

```
server.js        Node.js server: static files + JSON API (port 3000)
set-password.js  Creates the admin login (.admin-auth)
index.html       Single-page shell
style.css        Styles
js/              Frontend ES modules (core, components, editor, utils, stickman)
content/         One file per page (content/<page>.js) and menu.json
img's/           Images
Games/           Flash games (.swf)
```

Page content lives in `content/<page>.js`. The menu structure lives in `content/menu.json`. Both are edited through the built-in editor, which writes them via the API.

## Running locally

Requires Node.js 18 or newer.

```bash
node server.js
```

Then open <http://localhost:3000>. Set `PORT` to use a different port.

## Admin login

The editor and every endpoint that changes content require a login handled by the server. No credentials are stored in the code.

1. Create the admin account (the password is typed hidden, minimum 12 characters):

   ```bash
   node set-password.js
   ```

   This writes `.admin-auth` (git-ignored, never served) containing the username and a scrypt hash.
   Alternatively set the environment variables `ADMIN_USER` and `ADMIN_PASS_HASH`.

2. Open the console with the backtick key and run `login <user> <password>`. An *Editor* item then appears in the menu.

Without `.admin-auth` or the environment variables, login is disabled and the site is read-only.

### Security notes

- Sessions use an `HttpOnly`, `SameSite=Strict` cookie and expire after 12 hours.
- Failed logins are rate-limited per IP (5 attempts, then a 15-minute lockout).
- `/api/save`, `/api/save-menu`, `/api/rename-page`, `/api/restore`, `/api/history` and `/api/files` require a session. Cross-origin write requests are rejected.
- The static file server keeps requests inside the site folder and never serves `server.js`, `package*.json`, dotfiles, `.md` files or backups.
- When running behind a reverse proxy, forward `X-Real-IP` and `X-Forwarded-Proto` so rate limiting and the `Secure` cookie flag work correctly.

## Deployment

The site runs as a single Node.js process behind nginx (`proxy_pass http://localhost:3000`), for both `redubbledd.com` and `api.redubbledd.com`. Deploying means copying the project files to the server and restarting the process. Do not overwrite `content/` blindly: pages edited live in the editor would be lost.

## License

All rights reserved. The source is public for reference; please don't reuse the content or design without permission.
