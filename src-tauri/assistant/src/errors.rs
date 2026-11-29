//! What the assistant tells the page when something cannot be done: a stable code, what happened and
//! what the person can do (contracts/commands.md; FR-043, FR-060).
//!
//! Messages are built only from fixed text and values that are safe to show, so a key, a full
//! address or a provider's own words cannot end up in one.

use std::fmt;

use serde::Serialize;

use crate::secrets::env::VarName;

macro_rules! codes {
    ($($name:ident => $message:literal, $next:literal;)*) => {
        /// The stable name of a problem.
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
        #[serde(rename_all = "kebab-case")]
        pub enum Code {
            $($name,)*
        }

        impl Code {
            pub const ALL: &'static [Code] = &[$(Code::$name,)*];

            fn text(self) -> (&'static str, &'static str) {
                match self {
                    $(Code::$name => ($message, $next),)*
                }
            }
        }
    };
}

codes! {
    Off => "The assistant is off, or no model is selected.",
        "Turn the assistant on and choose a model.";
    NoConsent => "You have not agreed to send anything to this model.",
        "Read what would be sent and agree, or choose another model.";
    SettingsDamaged => "The assistant's settings file is damaged. It has not been changed.",
        "Repair or remove assistant.json in Dayplait's settings folder, then try again.";
    SettingsUnwritable => "The assistant's settings could not be saved.",
        "Check that the disk is not full and that Dayplait may write to its settings folder.";
    NoKey => "There is no key that matches this model.",
        "Enter the key again.";
    StoreBlocked => "This computer's secure storage cannot be used for the key.",
        "Keep the key in an environment variable you name, or for this session only.";
    StoreLocked => "This computer's secure storage is locked.",
        "Unlock it and try again. The key has not been moved.";
    EnvUnset => "The environment variable holding the key is unset or empty.",
        "Set it and start Dayplait again. An app started from the desktop may not see variables set in a terminal.";
    ConfirmSecretAddress => "This address appears to contain a key.",
        "Confirm that you want to use it. The whole address is then kept as a key is.";
    BadAddress => "This address cannot be used.",
        "Use an address that starts with https://, or http:// for a service on this computer, without a part starting with #.";
    BadHeader => "This extra header cannot be used.",
        "Use at most 10 headers with ordinary names, none that Dayplait sets itself, and values on one line.";
    BadCertificate => "This certificate file cannot be added.",
        "Choose a certificate file in PEM or DER form that has not expired.";
    ProxyScript => "Your computer chooses its proxy with a configuration script, which Dayplait does not run.",
        "Enter the proxy address in the assistant's network settings.";
    ProxyUnreachable => "The proxy cannot be reached.",
        "Check the proxy's address and port.";
    ProxyAuth => "The proxy needs a login, or refused the one given.",
        "Enter the proxy login. For a Windows-style login, use a forwarder on this computer such as Cntlm.";
    Certificate => "The secure connection was refused because a certificate is not trusted.",
        "If your company inspects connections, add its certificate in the network settings.";
    Blocked => "The address appears to be blocked by your network, or the service refused.",
        "Ask your company's IT staff whether the address is allowed.";
    Offline => "There is no internet connection, or the network blocks the address.",
        "Check your connection and try again.";
    Timeout => "No answer came in time.",
        "Try again. If it keeps happening behind a proxy, turn streaming off.";
    StreamBroken => "The reply broke off part-way.",
        "Try again. If it keeps happening behind a proxy, turn streaming off.";
    Auth => "The service did not accept the key or token.",
        "Check that it is correct, has not expired and may use this model.";
    Billing => "The service reports no credit or an exhausted budget.",
        "Check the account's billing with the provider.";
    Rate => "The service is limiting requests, or a spending limit is reached.",
        "Wait a little and try again.";
    ModelMissing => "The service has no such model or deployment.",
        "Check the model or deployment name.";
    TooLarge => "The request is too long for this model.",
        "Make the request shorter or choose another model.";
    Service => "The service could not answer properly.",
        "Try again later.";
    OllamaMissing => "Ollama is not installed or not running.",
        "Install Ollama and start it.";
    OllamaStopped => "Ollama is not running.",
        "Start Ollama and try again.";
    ModelNotDownloaded => "This model is not downloaded on this computer.",
        "Download it with Ollama and try again.";
    LocalNotLocal => "This model runs on Ollama's servers, not on this computer.",
        "Choose a model that runs on this computer.";
    MicDenied => "Dayplait may not use the microphone.",
        "Allow it in your computer's privacy settings, or type instead.";
    MicMissing => "No microphone can be used.",
        "Connect one, close other programs using it, or type instead.";
    SpeechModelMissing => "The speech model is not on this computer.",
        "Download it or add it from a file, or type instead.";
    DownloadFailed => "The speech model could not be downloaded.",
        "Try again, or add the file by hand.";
    ModelDamaged => "The speech model file is damaged.",
        "Remove it and download or add it again.";
    ModelWrongFile => "This is not the expected speech model file. Nothing of it was kept.",
        "Fetch exactly the file named and try again.";
    DiskSpace => "There is not enough disk space.",
        "Free some space and try again.";
    UnusableReply => "The model's answer could not be used, even after asking again.",
        "Say it another way, or choose another model. Your text is still here.";
    Outdated => "Your data changed since these changes were proposed.",
        "Look at the changes again before approving.";
    Busy => "A request is already running.",
        "Wait for it to finish or cancel it.";
    Cancelled => "Stopped.",
        "Send it again when you are ready.";
    Invalid => "Something entered is not acceptable.",
        "Check the entry and try again.";
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Error {
    pub code: Code,
    pub message: String,
    pub next: String,
}

impl Error {
    pub fn new(code: Code) -> Self {
        let (message, next) = code.text();
        Self {
            code,
            message: message.to_owned(),
            next: next.to_owned(),
        }
    }

    /// The same problem with a further sentence about what is wrong. Only fixed text can be added.
    pub fn because(code: Code, detail: &'static str) -> Self {
        let mut error = Self::new(code);
        error.message = format!("{} {detail}", error.message);
        error
    }

    /// Names the variable, which is not a secret and has a checked form.
    pub fn env_unset(name: &VarName) -> Self {
        let mut error = Self::new(Code::EnvUnset);
        error.message = format!(
            "The environment variable {} is unset or empty.",
            name.as_str()
        );
        error
    }
}

impl fmt::Display for Error {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for Error {}

pub type Result<T> = std::result::Result<T, Error>;

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    #[test]
    fn every_code_says_what_happened_and_what_to_do() {
        for &code in Code::ALL {
            let error = Error::new(code);
            for text in [&error.message, &error.next] {
                assert!(text.ends_with('.') && text.len() > 5, "{code:?}: {text}");
            }
        }
    }

    /// The table in the contract and the codes here are the same list.
    #[test]
    fn the_codes_are_the_ones_in_the_contract() {
        let contract = include_str!("../../../specs/002-ai-assistant/contracts/commands.md");
        let table = contract
            .split("| Code | Meaning |")
            .nth(1)
            .and_then(|rest| rest.split("\n\n").next())
            .expect("the table of codes");
        let listed: BTreeSet<&str> = table
            .lines()
            .filter_map(|line| line.split('|').nth(1))
            .flat_map(|cell| cell.split('`').skip(1).step_by(2))
            .collect();
        let defined: BTreeSet<String> = Code::ALL
            .iter()
            .map(|code| serde_json::to_value(code).unwrap().as_str().unwrap().into())
            .collect();
        let defined: BTreeSet<&str> = defined.iter().map(String::as_str).collect();
        assert_eq!(defined, listed);
    }
}
