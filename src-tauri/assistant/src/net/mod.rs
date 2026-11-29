//! The only way the assistant connects to anything (research.md R2, R3).
//!
//! Redirects are never followed, nothing is tried again by itself, an address on this computer is
//! reached directly, any other must be encrypted, and certificates are always checked against the
//! system's own list.

pub mod address;

use std::fmt;
use std::time::Duration;

use reqwest::header::{HeaderName, HeaderValue};
use reqwest::{Client, ClientBuilder, Method};
use tokio_util::sync::CancellationToken;
use url::Url;

use crate::errors::{Code, Error};

/// More than any reply Dayplait asks for.
const MAX_REPLY: usize = 8 * 1024 * 1024;
/// All that is said about the program making a request.
const CLIENT_NAME: &str = "Dayplait";

#[derive(Clone, Copy, Debug)]
pub struct Timeouts {
    /// For the connection to be made.
    pub connect: Duration,
    /// Between two pieces of a streamed reply, and before the first.
    pub idle: Duration,
    /// For a reply asked for in one piece.
    pub whole: Duration,
    /// For any request, however it is going.
    pub overall: Duration,
}

impl Default for Timeouts {
    fn default() -> Self {
        Self {
            connect: Duration::from_secs(10),
            idle: Duration::from_secs(60),
            whole: Duration::from_secs(180),
            overall: Duration::from_secs(300),
        }
    }
}

/// How the reply is wanted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reply {
    Streamed,
    Whole,
}

/// A request to be sent. It cannot be printed, since its headers and address may hold keys.
pub struct Outgoing {
    method: Method,
    url: Url,
    headers: Vec<(HeaderName, HeaderValue)>,
    body: Option<Vec<u8>>,
}

impl Outgoing {
    pub fn get(url: Url) -> Self {
        Self {
            method: Method::GET,
            url,
            headers: Vec::new(),
            body: None,
        }
    }

    pub fn post(url: Url, body: Vec<u8>) -> Self {
        Self {
            method: Method::POST,
            body: Some(body),
            ..Self::get(url)
        }
    }

    /// Adds a header whose value is not secret.
    pub fn header(self, name: &str, value: &str) -> Result<Self, Error> {
        self.add(name, value, false)
    }

    /// Adds a header holding a key or token.
    pub fn secret_header(self, name: &str, value: &str) -> Result<Self, Error> {
        self.add(name, value, true)
    }

    fn add(mut self, name: &str, value: &str, secret: bool) -> Result<Self, Error> {
        let bad = || Error::new(Code::BadHeader);
        let name = HeaderName::from_bytes(name.as_bytes()).map_err(|_| bad())?;
        let mut value = HeaderValue::from_bytes(value.as_bytes()).map_err(|_| bad())?;
        value.set_sensitive(secret);
        self.headers.push((name, value));
        Ok(self)
    }
}

/// Why no reply, or no complete reply, was received.
pub enum Failure {
    /// The address is neither encrypted nor on this computer; nothing was sent.
    Refused,
    Cancelled,
    Timeout,
    TooLarge,
    /// Anything else. The address has been removed from the error.
    Network(reqwest::Error),
}

impl Failure {
    fn from_network(error: reqwest::Error) -> Self {
        if error.is_timeout() {
            Self::Timeout
        } else {
            Self::Network(error.without_url())
        }
    }

    fn kind(&self) -> &'static str {
        match self {
            Self::Refused => "address refused",
            Self::Cancelled => "cancelled",
            Self::Timeout => "no answer in time",
            Self::TooLarge => "reply too large",
            Self::Network(error) if error.is_connect() => "no connection",
            Self::Network(_) => "connection broken",
        }
    }
}

// written by hand so that nothing inside an error is ever printed
impl fmt::Debug for Failure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "Failure({})", self.kind())
    }
}

impl fmt::Display for Failure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.kind())
    }
}

/// The first, rough reading of a failure; the connection test looks further.
impl From<Failure> for Error {
    fn from(failure: Failure) -> Self {
        Error::new(match &failure {
            Failure::Refused => Code::BadAddress,
            Failure::Cancelled => Code::Cancelled,
            Failure::Timeout => Code::Timeout,
            Failure::TooLarge => Code::Service,
            Failure::Network(error) if error.is_connect() => Code::Offline,
            Failure::Network(_) => Code::StreamBroken,
        })
    }
}

/// One pair of clients: for streamed replies and for replies in one piece.
struct Clients {
    streamed: Client,
    whole: Client,
}

impl Clients {
    fn new(timeouts: Timeouts) -> Result<Self, Error> {
        let build = |builder: ClientBuilder| {
            builder
                .build()
                .map_err(|_| Error::because(Code::Service, "Secure connections are unavailable."))
        };
        let base = || {
            Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .retry(reqwest::retry::never())
                .referer(false)
                // Dayplait chooses the proxy itself; none is taken up unasked
                .no_proxy()
                .connect_timeout(timeouts.connect)
                .user_agent(CLIENT_NAME)
        };
        Ok(Self {
            streamed: build(base().read_timeout(timeouts.idle))?,
            whole: build(base())?,
        })
    }
}

pub struct Net {
    timeouts: Timeouts,
    /// For addresses on this computer: never through a proxy.
    direct: Clients,
    /// For everything else. The proxy and added certificates are applied to these.
    outward: Clients,
}

impl Net {
    pub fn new(timeouts: Timeouts) -> Result<Self, Error> {
        // fails only when it is installed already
        let _ = rustls::crypto::ring::default_provider().install_default();
        Ok(Self {
            timeouts,
            direct: Clients::new(timeouts)?,
            outward: Clients::new(timeouts)?,
        })
    }

    /// Sends one request, once. Dropping what this returns drops the connection.
    pub async fn send(
        &self,
        request: Outgoing,
        reply: Reply,
        cancel: &CancellationToken,
    ) -> Result<Response, Failure> {
        if !address::is_allowed(&request.url) {
            return Err(Failure::Refused);
        }
        let clients = if address::is_this_computer(&request.url) {
            &self.direct
        } else {
            &self.outward
        };
        let (client, limit) = match reply {
            Reply::Streamed => (&clients.streamed, self.timeouts.overall),
            Reply::Whole => (
                &clients.whole,
                self.timeouts.whole.min(self.timeouts.overall),
            ),
        };
        let mut builder = client.request(request.method, request.url).timeout(limit);
        for (name, value) in request.headers {
            builder = builder.header(name, value);
        }
        if let Some(body) = request.body {
            builder = builder.body(body);
        }
        let response = unless_cancelled(cancel, builder.send()).await?;
        Ok(Response {
            inner: response,
            received: 0,
        })
    }
}

async fn unless_cancelled<T>(
    cancel: &CancellationToken,
    work: impl std::future::Future<Output = reqwest::Result<T>>,
) -> Result<T, Failure> {
    tokio::select! {
        // looked at first, so that nothing is started once cancelled
        biased;
        () = cancel.cancelled() => Err(Failure::Cancelled),
        result = work => result.map_err(Failure::from_network),
    }
}

pub struct Response {
    inner: reqwest::Response,
    received: usize,
}

impl Response {
    pub fn status(&self) -> u16 {
        self.inner.status().as_u16()
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.inner.headers().get(name)?.to_str().ok()
    }

    /// The next piece of the reply; `None` once it is complete.
    pub async fn chunk(&mut self, cancel: &CancellationToken) -> Result<Option<Vec<u8>>, Failure> {
        let piece = unless_cancelled(cancel, self.inner.chunk()).await?;
        if let Some(piece) = &piece {
            self.received += piece.len();
            if self.received > MAX_REPLY {
                return Err(Failure::TooLarge);
            }
        }
        Ok(piece.map(|bytes| bytes.to_vec()))
    }
}
