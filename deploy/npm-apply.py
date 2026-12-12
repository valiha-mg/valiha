#!/usr/bin/env python3
"""Apply the nginx-proxy-manager (NPM) hosts of valiha.mg and app.valiha.mg.

Run on the VPS, from the folder that holds npm-app.conf and npm-landing.conf:
    python3 npm-apply.py
It reads NPM_EMAIL and NPM_PASSWORD from ~/.npm-admin.env and calls the NPM API
on 127.0.0.1:81, so the password never goes over the internet. It is idempotent:
it creates what is missing (hosts, one Let's Encrypt certificate for the two
names) and sets the Advanced text of each host from the versioned files.
A file <domain>.local.conf in the same folder (VPS only, not versioned) goes at
the end of the Advanced text of that host.
"""
import json
import pathlib
import sys
import urllib.error
import urllib.request

API = 'http://127.0.0.1:81/api'
HERE = pathlib.Path(__file__).resolve().parent
HOSTS = {'app.valiha.mg': HERE / 'npm-app.conf', 'valiha.mg': HERE / 'npm-landing.conf'}
KEY = '__FEEDBACK_KEY__'
KEY_FILE = pathlib.Path.home() / '.valiha-feedback.key'


def env():
    pairs = (line.split('=', 1) for line in (pathlib.Path.home() / '.npm-admin.env').read_text().splitlines() if '=' in line)
    return {k.strip(): v.strip().strip('"\'') for k, v in pairs}


def advanced(conf):
    """Advanced text of a host, with the feedback key in place of the placeholder."""
    text = conf.read_text()
    if KEY not in text:
        return text
    if not KEY_FILE.is_file():
        sys.exit(f'{conf.name} needs {KEY_FILE}: run feedback-setup.sh first.')
    return text.replace(KEY, KEY_FILE.read_text().strip())


def call(method, path, token=None, body=None, timeout=30):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} {path}: HTTP {e.code} {e.read().decode(errors="replace")[:500]}')


def main():
    texts = {domain: advanced(conf) for domain, conf in HOSTS.items()}
    # Additions that stay on the VPS only (not versioned): <domain>.local.conf next to this script, at the end of the text.
    for domain in texts:
        local = HERE / f'{domain}.local.conf'
        if local.is_file():
            texts[domain] += '\n' + local.read_text()
    creds = env()
    token = call('POST', '/tokens', body={'identity': creds['NPM_EMAIL'], 'secret': creds['NPM_PASSWORD']})['token']
    names = sorted(HOSTS)

    cert = next((c for c in call('GET', '/nginx/certificates', token)
                 if c['provider'] == 'letsencrypt' and sorted(c['domain_names']) == names), None)
    existing = {d: h for h in call('GET', '/nginx/proxy-hosts', token) for d in h['domain_names']}
    if cert is None:
        # NPM answers the HTTP challenge from a temporary server block. An enabled host with the
        # same name and no certificate can take the request first: disable it during the request.
        for domain in names:
            if domain in existing and existing[domain]['enabled']:
                call('POST', f'/nginx/proxy-hosts/{existing[domain]["id"]}/disable', token)
        print('Requesting a Let\'s Encrypt certificate for', ', '.join(names))
        cert = call('POST', '/nginx/certificates', token,
                    {'provider': 'letsencrypt', 'domain_names': names, 'meta': {'dns_challenge': False}}, timeout=300)
    print('certificate', cert['id'], 'expires', cert.get('expires_on'))

    for domain, text in texts.items():
        body = {
            'domain_names': [domain],
            # Not used: the Advanced text has its own "location /". NPM requires a forward target.
            'forward_scheme': 'http', 'forward_host': '127.0.0.1', 'forward_port': 80,
            'certificate_id': cert['id'], 'ssl_forced': True, 'hsts_enabled': True, 'hsts_subdomains': False,
            'block_exploits': False, 'caching_enabled': False, 'allow_websocket_upgrade': False,
            'advanced_config': text,
        }
        host = existing.get(domain)
        if host:
            if host['domain_names'] != [domain]:
                sys.exit(f'Host {host["id"]} serves {host["domain_names"]}: fix it in the NPM interface first.')
            host = call('PUT', f'/nginx/proxy-hosts/{host["id"]}', token, body)
            if not host['enabled']:
                call('POST', f'/nginx/proxy-hosts/{host["id"]}/enable', token)
        else:
            host = call('POST', '/nginx/proxy-hosts', token, body)
        print(domain, '-> host', host['id'], 'online' if host.get('meta', {}).get('nginx_online', True) else 'OFFLINE', host.get('meta', {}).get('nginx_err') or '')


main()
