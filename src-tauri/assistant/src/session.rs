//! The conversation with the selected model. It is held in memory only: it is never written to the
//! data file or anywhere else, and quitting the app discards it (FR-029).

use serde::Serialize;

use crate::config::Id;

/// Where a request is (data-model.md "Request").
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum RequestState {
    Sending,
    Receiving,
    Checking,
    Retrying,
    Ready,
    Questions,
    Applying,
    Applied,
    Failed,
    Cancelled,
    Discarded,
}

impl RequestState {
    /// Whether something is still to happen: it is running, or waits for approval or an answer.
    pub fn is_open(self) -> bool {
        !matches!(
            self,
            Self::Applied | Self::Failed | Self::Cancelled | Self::Discarded
        )
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub id: Id,
    pub text: String,
    pub state: RequestState,
    /// Which conversation it belongs to: only that one may be told about it.
    #[serde(skip)]
    pub conversation: u64,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    /// The model the conversation belongs to.
    pub model_id: Option<Id>,
    /// Newest last.
    pub requests: Vec<Request>,
    /// Whether the current conversation holds anything that could be carried over.
    pub has_conversation: bool,
    #[serde(skip)]
    conversation: u64,
}

impl Session {
    /// A new conversation with `model`. Requests still running or waiting stay available, but no
    /// longer belong to it.
    pub fn start(&mut self, model: Option<Id>) {
        self.model_id = model;
        self.conversation += 1;
        self.has_conversation = false;
        self.requests.retain(|request| request.state.is_open());
    }

    /// Goes over to `model`: a new conversation, unless the user carries this one over.
    pub fn switch(&mut self, model: Option<Id>, carry_over: bool) {
        if model == self.model_id {
            return;
        }
        if carry_over {
            self.model_id = model;
        } else {
            self.start(model);
        }
    }

    /// Adds a request to the conversation.
    pub fn add(&mut self, text: String, state: RequestState) -> Id {
        let id = Id::random();
        self.has_conversation = true;
        self.requests.push(Request {
            id: id.clone(),
            text,
            state,
            conversation: self.conversation,
        });
        id
    }

    /// The requests of the current conversation: all that a model may be told about earlier ones.
    pub fn conversation(&self) -> impl Iterator<Item = &Request> {
        self.requests
            .iter()
            .filter(|request| request.conversation == self.conversation)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts<'a>(requests: impl Iterator<Item = &'a Request>) -> Vec<&'a str> {
        requests.map(|request| request.text.as_str()).collect()
    }

    fn talk() -> (Session, Id) {
        let model = Id::random();
        let mut session = Session::default();
        session.start(Some(model.clone()));
        session.add("done".into(), RequestState::Applied);
        session.add("waiting".into(), RequestState::Ready);
        session.add("asking".into(), RequestState::Questions);
        session.add("running".into(), RequestState::Receiving);
        (session, model)
    }

    #[test]
    fn switching_starts_a_new_conversation_and_keeps_what_waits() {
        let (mut session, _) = talk();
        let other = Id::random();
        session.switch(Some(other.clone()), false);
        assert_eq!(session.model_id, Some(other));
        assert_eq!(
            texts(session.requests.iter()),
            ["waiting", "asking", "running"]
        );
        // the new model is told nothing of them
        assert!(texts(session.conversation()).is_empty());
        assert!(!session.has_conversation);
        session.add("new".into(), RequestState::Sending);
        assert_eq!(texts(session.conversation()), ["new"]);
    }

    #[test]
    fn a_conversation_carried_over_goes_to_the_new_model() {
        let (mut session, _) = talk();
        let other = Id::random();
        session.switch(Some(other.clone()), true);
        assert_eq!(session.model_id, Some(other));
        assert!(session.has_conversation);
        assert_eq!(
            texts(session.conversation()),
            ["done", "waiting", "asking", "running"]
        );
    }

    #[test]
    fn choosing_the_model_already_in_use_changes_nothing() {
        let (mut session, model) = talk();
        session.switch(Some(model), false);
        assert_eq!(session.requests.len(), 4);
        assert_eq!(session.conversation().count(), 4);
    }
}
