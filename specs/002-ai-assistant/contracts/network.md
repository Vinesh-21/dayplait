# Contract: network, proxies, certificates and diagnosis

Settings: [data-model.md](../data-model.md) "NetworkSettings". Reasons: [research.md](../research.md)
R3, R15 to R17.

The same path and diagnosis serve cloud models and the speech model download. Rows about local
models apply from stage 2.

## Connection path
```text
destination on this computer  → direct, no proxy, no added certificates
otherwise                     → choose proxy → connect (tunnel) → TLS, system + added certificates
```

## Choosing the proxy
Inputs: destination, app setting, environment, computer settings. Output: `{ proxy | none, source,
note }` with `source` `app`, `environment`, `computer` or `none`.

| Step | Rule |
|---|---|
| 1 | destination on this computer → none |
| 2 | destination matches `NO_PROXY` → none, note "excluded by NO_PROXY" |
| 3 | app setting present → it |
| 4 | else `HTTPS_PROXY` or `https_proxy` → it; if unset, `HTTP_PROXY` or `http_proxy` → it |
| 5 | else the computer's fixed proxy, unless the destination is in its exclusions → it |
| 6 | else if the computer names a configuration script → error `proxy-script` |
| 7 | else none; note if automatic detection is on |

A proxy is `http://host:port` or `https://host:port`. A user name or password typed into it is moved
into the proxy login. Logins from the environment or computer are used if given there and are never
shown. The login stored in the app is used only for the app's own proxy setting.

## Certificates
System trust plus the added files. Adding: parse (PEM or DER, one or more certificates), copy, show
subject and SHA-256 fingerprint. There is no setting that skips checking.

## Streaming off
`NetworkSettings.streaming` false: cloud requests ask for one whole reply. The page shows progress
and then all proposals. Local models are not affected.

## Diagnosis
First matching row wins. Messages are plain text and never contain keys, logins, headers or full
addresses. The connection test always states the proxy host and its source, or "no proxy".

| Observed | Code | Message says |
|---|---|---|
| no key where expected; store fails | `no-key`, `store-blocked` | which way is blocked, and the other ways |
| named variable unset or empty | `env-unset` | the variable's name; that apps started from the desktop may not see terminal variables |
| computer uses a script only | `proxy-script` | enter the proxy address |
| proxy name or port fails | `proxy-unreachable` | the proxy and its source |
| tunnel 407 | `proxy-auth` | login required or wrong; if only NTLM or Negotiate is offered, use a local forwarder such as Cntlm |
| certificate rejected | `certificate` | whether a company certificate can be added |
| tunnel or reply 403 from the proxy; connection reset after tunnel; a web page where data was expected | `blocked` | the address may be blocked by the network or company; if it could also be the provider refusing, both |
| name not found and no other host resolves; no network | `offline` | no internet; or blocked, naming both when unsure |
| no answer in time | `timeout` | and, if streaming, that a proxy may hold replies back |
| stream breaks or stalls part-way | `stream-broken` | turn streaming off |
| 401 | `auth` | key or token wrong, expired or revoked |
| 402, quota or spend errors | `billing` | no credit |
| 403 from the provider | `auth` | no access to this model or service |
| 404 | `model-missing` | model or deployment not found |
| 429 | `rate` | try later, or the spending limit is reached |
| 5xx | `service` | the provider has a problem |
| local: refused | `ollama-stopped` or `ollama-missing` | start Ollama; or install and start it |
| local: model not listed | `model-not-downloaded` | the command that downloads it |

## Tests (test proxy in the crate's tests)
Every row; every choosing step; a local request with a proxy set from each source reaches no proxy
(SC-013); login and inspecting proxy complete a request once configured (SC-014); marker key and
password absent everywhere; no redirect followed through a proxy.
