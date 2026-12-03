//! The only way the assistant connects to anything (research.md R2, R3).
//!
//! Redirects are never followed, nothing is tried again by itself, an address on this computer is
//! reached directly, any other must be encrypted, and certificates are always checked against the
//! system's own list.

pub mod address;
pub mod b64;
pub mod certs;
pub mod diagnose;
pub mod probe;
pub mod proxy;
pub mod system_proxy;

use std::fmt;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use reqwest::header::{HeaderName, HeaderValue};
use reqwest::{Client, ClientBuilder, Method};
use tokio_util::sync::CancellationToken;
use url::Url;

use crate::errors::{Code, Error};
use proxy::Route;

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
    /// The way to the address could not be made ready.
    Setup(Error),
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
            Self::Setup(_) => "not ready",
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
            Failure::Setup(error) => return error.clone(),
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
    fn new(timeouts: Timeouts, route: &Route, certificates: &[Vec<u8>]) -> Result<Self, Error> {
        let build = |builder: ClientBuilder| {
            builder
                .build()
                .map_err(|_| Error::because(Code::Service, "Secure connections are unavailable."))
        };
        let base = || -> Result<ClientBuilder, Error> {
            let mut builder = Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .retry(reqwest::retry::never())
                .referer(false)
                // Dayplait chooses the proxy itself; none is taken up unasked
                .no_proxy()
                .connect_timeout(timeouts.connect)
                .user_agent(CLIENT_NAME);
            if let Some(proxy) = &route.proxy {
                let mut chosen = reqwest::Proxy::all(proxy.as_str())
                    .map_err(|_| Error::new(Code::BadAddress))?;
                if let Some(login) = &route.login {
                    chosen = chosen.basic_auth(login.user.expose(), login.password.expose());
                }
                builder = builder.proxy(chosen);
            }
            // those the computer trusts, and these besides; never fewer, and checking is never off
            let added: Vec<_> = certificates
                .iter()
                .filter_map(|der| reqwest::Certificate::from_der(der).ok())
                .collect();
            if !added.is_empty() {
                builder = builder.tls_certs_merge(added);
            }
            Ok(builder)
        };
        Ok(Self {
            streamed: build(base()?.read_timeout(timeouts.idle))?,
            whole: build(base()?)?,
        })
    }
}

/// How a request reaches an address that is not on this computer: through which proxy, and
/// trusting which added certificates besides the computer's own.
#[derive(Clone)]
pub struct Way {
    pub route: Route,
    certificates: Vec<Vec<u8>>,
}

impl Way {
    pub fn new(route: Route, certificates: Vec<Vec<u8>>) -> Self {
        Self {
            route,
            certificates,
        }
    }

    /// No proxy and no added certificate.
    pub fn plain() -> Self {
        Self::new(Route::direct(), Vec::new())
    }

    fn same_as(&self, other: &Self) -> bool {
        let (a, b) = (&self.route, &other.route);
        let login = |route: &Route| {
            route
                .login
                .as_ref()
                .map(|l| (l.user.expose().to_owned(), l.password.expose().to_owned()))
        };
        a.proxy == b.proxy && login(a) == login(b) && self.certificates == other.certificates
    }
}

/// The most ways kept ready at once; a person has one or two.
const MAX_WAYS: usize = 4;

pub struct Net {
    timeouts: Timeouts,
    /// For addresses on this computer: never through a proxy.
    direct: Clients,
    /// For everything else, made when first needed for a way.
    outward: Mutex<Vec<(Way, Arc<Clients>)>>,
}

impl Net {
    pub fn new(timeouts: Timeouts) -> Result<Self, Error> {
        // fails only when it is installed already
        let _ = rustls::crypto::ring::default_provider().install_default();
        Ok(Self {
            timeouts,
            direct: Clients::new(timeouts, &Route::direct(), &[])?,
            outward: Mutex::new(Vec::new()),
        })
    }

    fn outward_for(&self, way: &Way) -> Result<Arc<Clients>, Error> {
        let mut ready = self.outward.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((_, clients)) = ready.iter().find(|(known, _)| known.same_as(way)) {
            return Ok(clients.clone());
        }
        let made = Arc::new(Clients::new(self.timeouts, &way.route, &way.certificates)?);
        if ready.len() >= MAX_WAYS {
            ready.remove(0);
        }
        ready.push((way.clone(), made.clone()));
        Ok(made)
    }

    /// Sends one request, once, with no proxy.
    pub async fn send(
        &self,
        request: Outgoing,
        reply: Reply,
        cancel: &CancellationToken,
    ) -> Result<Response, Failure> {
        self.send_by(&Way::plain(), request, reply, cancel).await
    }

    /// Sends one request, once, the way given. An address on this computer is reached directly,
    /// whatever the way says. Dropping what this returns drops the connection.
    pub async fn send_by(
        &self,
        way: &Way,
        request: Outgoing,
        reply: Reply,
        cancel: &CancellationToken,
    ) -> Result<Response, Failure> {
        if !address::is_allowed(&request.url) {
            return Err(Failure::Refused);
        }
        let outward;
        let clients = if address::is_this_computer(&request.url) {
            &self.direct
        } else {
            outward = self.outward_for(way).map_err(Failure::Setup)?;
            outward.as_ref()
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
