//! Server-sent events, the form of a streamed reply. A reply may be cut into pieces anywhere, even
//! inside a character.

use tokio_util::sync::CancellationToken;

use crate::errors::Result;
use crate::net::Response;

pub struct Events {
    response: Response,
    /// Received and not yet read as lines.
    waiting: Vec<u8>,
    /// How much of the start of `waiting` is known to hold no line break, so that a very long line
    /// is not searched again with every piece.
    searched: usize,
}

impl Events {
    pub fn new(response: Response) -> Self {
        Self {
            response,
            waiting: Vec::new(),
            searched: 0,
        }
    }

    /// The data of the next event; `None` once the reply has ended. An event that the end cuts
    /// short is not returned.
    pub async fn next(&mut self, cancel: &CancellationToken) -> Result<Option<String>> {
        let mut data: Option<String> = None;
        loop {
            let mut read = 0;
            loop {
                let from = self.searched.max(read);
                let Some(found) = self.waiting[from..].iter().position(|&b| b == b'\n') else {
                    break;
                };
                let end = from + found;
                let line = &self.waiting[read..end];
                read = end + 1;
                let line = line.strip_suffix(b"\r").unwrap_or(line);
                if line.is_empty() {
                    if data.is_some() {
                        self.waiting.drain(..read);
                        self.searched = 0;
                        return Ok(data);
                    }
                } else if let Some(value) = line.strip_prefix(b"data:") {
                    let value = value.strip_prefix(b" ").unwrap_or(value);
                    let value = String::from_utf8_lossy(value);
                    match &mut data {
                        Some(data) => {
                            data.push('\n');
                            data.push_str(&value);
                        }
                        None => data = Some(value.into_owned()),
                    }
                }
                // event names and comments are not needed: the data says what it is
            }
            self.waiting.drain(..read);
            self.searched = self.waiting.len();
            match self.response.chunk(cancel).await? {
                Some(piece) => self.waiting.extend_from_slice(&piece),
                None => return Ok(None),
            }
        }
    }
}
