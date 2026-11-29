# Contract: model providers

One trait, implemented per provider, in `src-tauri/assistant/src/providers/`. Stage 1 builds the
cloud providers; Ollama follows in stage 2 on the same trait.

```text
trait Provider: Send + Sync
  list_models(cancel)                           -> models (id, size limit if known) | Error
  check(model, cancel)                          -> ok | Error
  complete(Completion, deltas, cancel)          -> Attempt { bodies, stop | Error }

Completion { model, instructions, data, schema, max_output, stream }
deltas: pieces of answer text, in order (one piece when stream is false)
stop: complete | cut-off | refused
```

`check` sends no workspace data: it asks about the model (`GET` of that model; the model list of a
compatible service) or, where that cannot answer (Azure, or a service without the model in a list),
sends the smallest request, whose only text is fixed. `bodies` holds every body sent, in order,
including one that failed.

The trait knows nothing about tasks or approval. Adding a provider adds one implementation; a later
`embed` ability can be added without changing the others.

| | Ollama | Claude | OpenAI | Compatible | Azure | Gemini |
|---|---|---|---|---|---|---|
| Where it runs | This computer | Cloud | Cloud | Cloud | Cloud | Cloud |
| Stream | JSON lines | events | events | events | events | events |
| Schema field | `format` | `output_config.format` | `response_format` | `response_format`, then weaker | `response_format` | `generationConfig.responseFormat.text` |
| Key header | none | `x-api-key` | `Authorization` | `Authorization` (key or token) + extra headers | `api-key` | `x-goog-api-key` |
| Streaming off | not affected | one reply | one reply | one reply | one reply | one reply |
| Model list | `/api/tags` | `/v1/models` | `/v1/models` | `/models` or typed | typed | `/v1beta/models` |

Addresses and fixed parameters: [research.md](../research.md) R4–R7.

## Shapes
Request, reply and error shapes as confirmed from the providers' documentation are in
[research.md](../research.md) R5–R7, "Confirmed".

| Observed | Code |
|---|---|
| 401, 403 | `auth` |
| 402; 429 naming a quota, credit or spend limit | `billing` |
| 404 | `model-missing` |
| 413; 400 naming the context length | `too-large` |
| 429 | `rate` |
| other status, a redirect included | `service` |
| a reply that is not in the provider's shape | `service` |
| an error event, or a stream that ends without its last event | `stream-broken` (`rate` or `service` where the event says so) |

## Every implementation MUST
- use the shared clients from `net/`: no redirects; this computer without proxy; elsewhere the chosen
  proxy and certificates; certificate checking never off;
- take secrets only from the secret store, at the moment of the request;
- refuse to start without a valid agreement (cloud) or when the Ollama model is not local;
- send nothing but the Completion's content, the model name and the fixed parameters; no user,
  device or app identifiers beyond a generic client name;
- return the exact body it sent (without headers) for the SentRecord;
- stop within one second of cancellation and drop the connection;
- map failures to the codes in [commands.md](commands.md) and [network.md](network.md) without passing
  on the provider's text, full addresses, or headers.

## Tests (mock server)
For each provider: request shape and headers, streamed and not; a streamed answer split at awkward
points; refusal; cut-off; each error status; a redirect (not followed, key not repeated);
cancellation; timeout; and the marker key and header value absent from every error and record.
