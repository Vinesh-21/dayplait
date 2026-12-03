//! What setting up needs: what each type of model needs, the ways of keeping a key that this
//! computer offers, and the words about company networks (FR-057, FR-058, FR-059). Nothing here
//! contacts anything; the connection test that follows is in the service.

use serde::Serialize;

use crate::config::Provider;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypeNeeds {
    pub provider: Provider,
    pub label: &'static str,
    pub needs: Vec<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyWay {
    /// What the page sends as `storage`: `automatic`, `env` or `session`.
    pub way: &'static str,
    pub label: &'static str,
    pub note: &'static str,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub types: Vec<TypeNeeds>,
    /// The ways of keeping a key this computer offers, the first being the one tried first.
    pub ways: Vec<KeyWay>,
    /// Where the first way goes when it cannot be used.
    pub fallback: &'static str,
    /// What a company network may need.
    pub company: Vec<&'static str>,
}

const ACCOUNT: &str = "An account with the provider, with billing set up";
const KEY: &str = "An API key from that account";

pub fn info() -> Info {
    let simple = |provider, label| TypeNeeds {
        provider,
        label,
        needs: vec![ACCOUNT, KEY],
    };
    let windows = cfg!(windows);
    Info {
        types: vec![
            simple(Provider::Anthropic, "Claude (Anthropic)"),
            simple(Provider::OpenAi, "OpenAI"),
            simple(Provider::Gemini, "Google Gemini"),
            TypeNeeds {
                provider: Provider::Azure,
                label: "Azure OpenAI",
                needs: vec![
                    "An Azure OpenAI resource with a model deployed",
                    "Its resource address, the name of the deployment and the API version",
                    "An API key for the resource. Signing in with a work account is not supported: where keys are turned off, ask for a company gateway",
                ],
            },
            TypeNeeds {
                provider: Provider::Compatible,
                label: "Compatible service or company gateway",
                needs: vec![
                    "The service's address and the model's name",
                    "An API key or access token, or only the extra headers the service asks for",
                ],
            },
        ],
        ways: vec![
            KeyWay {
                way: "automatic",
                label: "This computer’s secure storage",
                note: if windows {
                    "Windows Credential Manager"
                } else {
                    "The Keychain"
                },
            },
            KeyWay {
                way: "env",
                label: "An environment variable you name",
                note: "Only the name is saved. A new value under the same name is not noticed.",
            },
            KeyWay {
                way: "session",
                label: "This session only",
                note: "Forgotten when Dayplait closes, and asked for again with the agreement.",
            },
        ],
        fallback: if windows {
            "If the secure storage cannot be used, the key is encrypted for your Windows account instead and kept apart from your data. It is never written in readable form."
        } else {
            "If the secure storage cannot be used, use a variable or this session only. A key is never written in readable form."
        },
        company: vec![
            "A proxy can be entered in the network settings. Dayplait also follows the HTTPS_PROXY, HTTP_PROXY and NO_PROXY variables and the computer’s own settings.",
            "A proxy that asks for a Windows-style login (NTLM or Kerberos) needs a forwarder such as Cntlm, which you install and run on this computer. Where one cannot be installed, that kind of proxy is not supported: ask your IT staff for an exception for the provider’s address, or for a company AI gateway.",
            "A network that inspects secure connections needs its certificate added in the network settings.",
        ],
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_type_is_described_and_none_is_local() {
        let info = super::info();
        assert_eq!(info.types.len(), 5);
        assert!(info.types.iter().all(|t| !t.needs.is_empty()));
        let said = serde_json::to_string(&info).unwrap().to_lowercase();
        assert!(!said.contains("ollama"));
        assert!(said.contains("work account is not supported"));
        assert!(said.contains("cntlm"));
    }
}
