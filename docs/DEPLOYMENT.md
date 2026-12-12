# Deployment

The learner app and the studio (`app/`, one PWA) and the landing page
(`site/`) are static files on the VPS `donovan-ratefison.mg`.
nginx-proxy-manager (NPM, in Docker) serves them.

| Address | Content |
|---|---|
| `https://app.valiha.mg` | learner app (`/`) and studio (`/studio.html`) |
| `https://valiha.mg` | landing page (`site/`): the app, the studio, the library, the question on online classes |
| `https://valiha-mg.github.io/valiha-library/` | library, GitHub Pages of `valiha-library` |

## Flow

```
push to main
  -> .github/workflows/deploy.yml
       verify: npm test (with valiha-library next to the repository)
       deploy: VERSION in app/sw.js, app/version.txt = commit
               copy of site/ in app/site
               tar.gz of app/ -> ssh valiha-deploy@donovan-ratefison.mg "deploy <sha>"
  -> /usr/local/bin/valiha-receive (forced command of the key)
       checks the archive, extracts it in releases/<sha>
       previous -> old release, current -> releases/<sha> (atomic switch)
       keeps the 5 newest releases
  -> NPM serves /data/valiha/current (host: /home/donovan/dockers/nginx/data/valiha/current)
       app.valiha.mg: current/, except current/site/ (404)
       valiha.mg: current/site/
  -> the workflow reads https://app.valiha.mg/version.txt
       not the commit after 30 s: ssh "rollback <sha>", the job fails
```

`current` and `previous` are relative links (`releases/<sha>`): the NPM
container sees the tree at `/data/valiha`, so an absolute link breaks there.
A pull request runs `verify` only.

The landing page is in the release of the app, so it has the same version
check and the same rollback. `site/` has no service worker.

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
| `app.valiha.mg` | `deploy/npm-app.conf`: root, gzip, security headers, CSP, `no-cache`, `/site/` refused (404), feedback endpoint |
| `valiha.mg` | `deploy/npm-landing.conf`: root `current/site`, gzip, security headers, CSP (no microphone, no MIDI), `no-cache`, feedback endpoint |

`deploy/npm-apply.py` applies the two hosts through the NPM API on the VPS.
Copy it with the two `.conf` files into one folder on the VPS, put
`NPM_EMAIL=` and `NPM_PASSWORD=` in `~/.npm-admin.env` (mode 600), then run
`python3 npm-apply.py`. It creates what is missing and sets the Advanced
text again. Run it after each change of a `.conf` file. A file `<domain>.local.conf` in
the same folder on the VPS goes at the end of the Advanced text of that host.
It is not versioned: it holds additions that stay on the VPS only. It reads
`~/.valiha-feedback.key` and puts the key in place of `__FEEDBACK_KEY__`
(see "Feedback endpoint"). It stops if the text has the placeholder and the
file is missing.

`Cache-Control: no-cache` on all files: the browser revalidates each file
(304 when it did not change). The service worker cache name changes at each
deploy (`VERSION` in `app/sw.js`).

## Feedback endpoint

The learner app and the studio send problem reports and ideas with
`POST /api/feedback`. The landing page sends the same request for its button
"Ça m'intéresse" of the online classes (`page: 'studio'`, `kind: 'idea'`).
Each host has its own `location = /api/feedback`, with one accepted origin.
There is no new container:

```
app or studio: POST https://app.valiha.mg/api/feedback (JSON, 8 KB at most)
landing page:  POST https://valiha.mg/api/feedback
  -> NPM, location = /api/feedback (deploy/npm-app.conf, deploy/npm-landing.conf)
       adds the header X-Valiha-Key (secret key)
  -> n8n webhook http://91.99.87.107:5678/webhook/valiha-feedback
       workflow "Valiha feedback" (deploy/n8n-feedback.json)
       checks the key, the body, the anti-spam rules
  -> GitHub issue in the private repository valiha-mg/retours
       labels problème or idée, and app or studio
```

Answers: 204 sent; 400, 403, 413 refused (the client drops the report);
429, 404 (workflow not active), 5xx kept by the client and sent later.

Anti-spam layers:

| Layer | Where | Answer |
|---|---|---|
| Only the scripts of the app and of the landing page send the request, as JSON. The landing page has a small form: a button, an optional email, a honeypot field | client | |
| Only POST, only `Origin: https://app.valiha.mg` (app host) or `https://valiha.mg` (landing host) | NPM | 405, 403 |
| Body of 8 KB at most | NPM | 413 |
| 1 request per minute per IP, burst of 4, one zone for the two hosts | NPM (`limit_req`) | 429 |
| Secret header: port 5678 is public, so only NPM can call the webhook | n8n | 403 |
| Body checked against the contract | n8n | 400 |
| Honeypot field `hp` not empty, or form sent in less than 3 s (`ms`: from the opening of the form, or from the load of the landing page) | n8n | 204, no issue |
| 50 issues per UTC day at most | n8n (static data) | 429 |

The issue body puts all user text in fenced blocks: a report cannot show
links or @mentions.

### One-time setup

1. GitHub: create a fine-grained token. Resource owner `valiha-mg`,
   repository access "Only select repositories": `retours`. Permission
   Issues: read and write. Nothing else.
2. n8n: create a credential of type "GitHub API" with the name
   `GitHub valiha retours` and the token. Create it before step 3: the
   import can then find it by name.
3. Copy `deploy/feedback-setup.sh`, `deploy/n8n-feedback.json`,
   `deploy/npm-apply.py`, `deploy/npm-app.conf` and `deploy/npm-landing.conf`
   into one folder on the VPS, then run `bash feedback-setup.sh`. It creates
   `~/.valiha-feedback.key` (mode 600) if it is missing, adds the zone
   `valiha_feedback` to `/data/nginx/custom/http_top.conf` in `nginx-app-1`
   if it is missing, and imports the workflow (inactive) with the key in it.
4. Run `python3 npm-apply.py` (it needs `~/.npm-admin.env`).
5. n8n: open the workflow "Valiha feedback", node "Create issue", select the
   credential `GitHub valiha retours`, then activate (publish) the workflow.

The script can run again. It keeps the key and the zone. The workflow has a
fixed id, so the import replaces it: do step 5 again after that. A new key
(delete the file, run the script) needs steps 4 and 5 again.

### Test

This command creates a real issue (it counts in the 50 per day):

```
curl -si https://app.valiha.mg/api/feedback \
  -H 'Origin: https://app.valiha.mg' -H 'Content-Type: application/json' \
  --data '{"id":"0b0e3c1e-4c1d-4f0a-9d8e-1f2a3b4c5d6e","kind":"idea","text":"Test of the feedback endpoint.","email":"","page":"app","lang":"en","context":null,"hp":"","ms":5000}' \
  | head -1
```

Expected: `HTTP/2 204`, and a new issue `[idée] Test of the feedback
endpoint.` in `valiha-mg/retours`. Without the `Origin` header: 403. For
the landing page, use `https://valiha.mg/api/feedback` and
`Origin: https://valiha.mg`.

## Rollback

- Run the workflow "Deploy" again on an older commit of `main` (a revert
  commit, or "Re-run jobs" of an older run). A release that is still in
  `releases/` becomes live again with no new extraction.
- Or, on the VPS, while `<sha>` is live:
  `sudo -u valiha-deploy env SSH_ORIGINAL_COMMAND="rollback <sha>" /usr/local/bin/valiha-receive`. `previous`
  becomes live, then the link `previous` is removed: one step back only.
