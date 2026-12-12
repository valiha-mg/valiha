# Deployment

The learner app and the studio (`app/`, one PWA) are static files on the VPS
`donovan-ratefison.mg`. nginx-proxy-manager (NPM, in Docker) serves them.

| Address | Content |
|---|---|
| `https://app.valiha.mg` | learner app (`/`) and studio (`/studio.html`) |
| `https://valiha.mg` | 302 redirect to `app.valiha.mg` (landing page later) |
| `https://valiha-mg.github.io/valiha/` | old address: redirect to `app.valiha.mg` |
| `https://valiha-mg.github.io/valiha-library/` | library, GitHub Pages of `valiha-library` |

## Flow

```
push to main
  -> .github/workflows/deploy.yml
       verify: npm test (with valiha-library next to the repository)
       deploy: VERSION in app/sw.js, app/version.txt = commit
               tar.gz of app/ -> ssh valiha-deploy@donovan-ratefison.mg "deploy <sha>"
  -> /usr/local/bin/valiha-receive (forced command of the key)
       checks the archive, extracts it in releases/<sha>
       previous -> old release, current -> releases/<sha> (atomic switch)
       keeps the 5 newest releases
  -> NPM serves /data/valiha/current (host: /home/donovan/dockers/nginx/data/valiha/current)
  -> the workflow reads https://app.valiha.mg/version.txt
       not the commit after 30 s: ssh "rollback <sha>", the job fails
```

`current` and `previous` are relative links (`releases/<sha>`): the NPM
container sees the tree at `/data/valiha`, so an absolute link breaks there.
A pull request runs `verify` only.

## Secrets and keys

- `DEPLOY_SSH_KEY`: private ed25519 key of the deploy, a secret of the
  GitHub environment `production`. Only the `deploy` job of `main` reads it.
- `deploy/known_hosts`: host key of `donovan-ratefison.mg`. ssh refuses any
  other host key (`StrictHostKeyChecking=yes`). Update this file when the
  VPS gets a new host key.
- The public key goes to the VPS with `deploy/setup-vps.sh` only.

## One-time setup of the VPS

Copy `deploy/valiha-receive`, `deploy/setup-vps.sh` and the public key
`valiha-deploy.pub` into one folder on the VPS, then:

```
sudo bash setup-vps.sh <folder>
```

The script can run again (for example after a change of `valiha-receive`).
It creates the system account `valiha-deploy`. This account can write only
in `/home/donovan/dockers/nginx/data/valiha`. root owns
`/usr/local/bin/valiha-receive` and `authorized_keys`, so the key can run
`valiha-receive` only (`restrict,command=...`).

## NPM

Two proxy hosts, each with:

- a Let's Encrypt certificate (one certificate for `valiha.mg` and
  `app.valiha.mg`), Force SSL, HSTS;
- "Cache Assets" off: it adds a location that proxies the CSS and JS files;
- any forward host and port: the Advanced text replaces `location /`, so
  NPM proxies nothing.

The Advanced text of each host is a versioned file:

| Host | Advanced text |
|---|---|
| `app.valiha.mg` | `deploy/npm-app.conf`: root, gzip, security headers, CSP, `no-cache` |
| `valiha.mg` | `deploy/npm-landing.conf`: 302 to `app.valiha.mg` |

`deploy/npm-apply.py` applies the two hosts through the NPM API on the VPS.
Copy it with the two `.conf` files into one folder on the VPS, put
`NPM_EMAIL=` and `NPM_PASSWORD=` in `~/.npm-admin.env` (mode 600), then run
`python3 npm-apply.py`. It creates what is missing and sets the Advanced
text again. Run it after each change of a `.conf` file.

`Cache-Control: no-cache` on all files: the browser revalidates each file
(304 when it did not change). The service worker cache name changes at each
deploy (`VERSION` in `app/sw.js`).

## Rollback

- Run the workflow "Deploy" again on an older commit of `main` (a revert
  commit, or "Re-run jobs" of an older run). A release that is still in
  `releases/` becomes live again with no new extraction.
- Or, on the VPS, while `<sha>` is live:
  `sudo -u valiha-deploy env SSH_ORIGINAL_COMMAND="rollback <sha>" /usr/local/bin/valiha-receive`. `previous`
  becomes live, then the link `previous` is removed: one step back only.

## Old Pages address

`.github/workflows/pages.yml` publishes `deploy/pages-redirect/` on
`valiha-mg.github.io/valiha/`: pages that send the visitor to
`app.valiha.mg`, and a `sw.js` that deletes the offline copy of the old
app and removes itself.
