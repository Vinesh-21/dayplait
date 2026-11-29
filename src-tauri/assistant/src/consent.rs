//! The agreement without which nothing is sent to a cloud model: what it says, giving and
//! withdrawing it, and checking it (FR-011, FR-046, FR-048).

use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::config::{Consent, Id, Model, Provider, Storage};
use crate::errors::{Code, Error, Result};
use crate::providers;

/// Which wording this is. Raised whenever what the agreement says changes.
pub const TEXT_VERSION: u32 = 1;

/// What a request may carry in this version (contracts/model-output.md "Sent").
const SENT: [&str; 6] = [
    "The request you type or speak, and your answers to the questions asked about it.",
    "Today’s date and weekday.",
    "Numbers, titles, statuses and dates of the tasks the request may be about.",
    "Today’s plan.",
    "Open questions from your Doubts page, answered ones that match the request, and the names of the people asked.",
    "Titles of notes that match the request.",
];
const OTHER_TEXT: &str = "Any note, board or document text that is part of a request is covered by this agreement. This version does not send the text of your notes, working notes or boards; note titles may be sent.";
const COMPANY: &str = "Sending work content to an outside provider may be against your company’s rules. Check them before you agree.";
const NETWORK: &str =
    "A company network or proxy between you and the service may be able to read what is sent.";

/// What the agreement screen says.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Description {
    /// Who receives the data.
    pub recipient: String,
    /// The server and path it goes to.
    pub destination: String,
    pub sent: Vec<String>,
    pub other_text: String,
    pub cost: String,
    pub network: String,
    /// Shown while no model has been agreed to.
    pub company_rules: Option<String>,
    pub text_version: u32,
}

pub fn recipient(model: &Model) -> String {
    let server = model.bound_server().unwrap_or_default();
    match model.provider {
        Provider::Anthropic => "Anthropic".to_owned(),
        Provider::OpenAi => "OpenAI".to_owned(),
        Provider::Gemini => "Google".to_owned(),
        Provider::Azure => format!("your Azure OpenAI service at {server}"),
        Provider::Compatible => format!("the service at {server}"),
        Provider::Ollama => "this computer".to_owned(),
    }
}

/// The server and path that will receive the model's data.
pub fn destination(model: &Model) -> String {
    providers::destination(model)
}

/// `first` is whether no model has been agreed to yet.
pub fn describe(model: &Model, first: bool) -> Description {
    let recipient = recipient(model);
    Description {
        destination: destination(model),
        sent: SENT.map(str::to_owned).to_vec(),
        other_text: OTHER_TEXT.to_owned(),
        cost: format!(
            "You may be charged for use of {recipient}, including for a second attempt when an answer cannot be used. Testing the model may also send a very small request."
        ),
        network: NETWORK.to_owned(),
        company_rules: first.then(|| COMPANY.to_owned()),
        text_version: TEXT_VERSION,
        recipient,
    }
}

/// Whether the model's agreement still stands. One for a key kept only for the session counts only
/// in the run of the app that took it: `this_run` lists those.
pub fn is_agreed(model: &Model, this_run: &BTreeSet<Id>) -> bool {
    model.consent.as_ref().is_some_and(|consent| {
        consent.provider == model.provider
            && consent.key_id == model.key_id
            && consent.destination == destination(model)
            && (model.storage != Some(Storage::Session) || this_run.contains(&model.id))
    })
}

/// Records that the user agreed to what the agreement says now.
pub fn give(model: &mut Model) {
    model.consent = Some(Consent {
        at: time_now(),
        provider: model.provider,
        destination: destination(model),
        key_id: model.key_id.clone(),
        text_version: TEXT_VERSION,
    });
}

/// Proof that a model was agreed to when it was asked. Only [`permit`] makes one, and no provider
/// can be made without it.
pub struct Permit(Model);

impl Permit {
    pub(crate) fn model(&self) -> &Model {
        &self.0
    }
}

pub fn permit(model: &Model, this_run: &BTreeSet<Id>) -> Result<Permit> {
    if is_agreed(model, this_run) {
        Ok(Permit(model.clone()))
    } else {
        Err(Error::new(Code::NoConsent))
    }
}

/// Now, as `YYYY-MM-DDTHH:MM:SSZ`.
fn time_now() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    time(seconds)
}

/// Seconds since the start of 1970, as `YYYY-MM-DDTHH:MM:SSZ`.
fn time(seconds: u64) -> String {
    let (days, rest) = (seconds / 86_400, seconds % 86_400);
    // days to a calendar date, counting from 1 March of year 0 so that leap days come last
    let days = days + 719_468;
    let era = days / 146_097;
    let of_era = days % 146_097;
    let year_of_era = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_from_march = (5 * of_year + 2) / 153;
    let day = of_year - (153 * month_from_march + 2) / 5 + 1;
    let month = if month_from_march < 10 {
        month_from_march + 3
    } else {
        month_from_march - 9
    };
    let year = era * 400 + year_of_era + u64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn times_are_written_as_dates() {
        for (seconds, written) in [
            (0, "1970-01-01T00:00:00Z"),
            (951_782_400, "2000-02-29T00:00:00Z"),
            (1_709_251_199, "2024-02-29T23:59:59Z"),
            (1_795_944_645, "2026-11-29T09:30:45Z"),
            (4_102_444_800, "2100-01-01T00:00:00Z"),
        ] {
            assert_eq!(time(seconds), written);
        }
    }
}
