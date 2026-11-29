//! Which addresses may be used, which appear to hold a key, and which extra headers are allowed
//! (research.md R3).

use std::net::{Ipv4Addr, Ipv6Addr, ToSocketAddrs};

use url::{Host, Url};

use crate::errors::{Code, Error, Result};

pub const MAX_HEADERS: usize = 10;
const MAX_HEADER_NAME: usize = 100;
const MAX_HEADER_VALUE: usize = 2000;
/// A part of a path this long that mixes letters and digits is taken to be a key (FR-047).
const KEY_LENGTH: usize = 24;
/// Headers Dayplait or the connection sets itself.
const OWN_HEADERS: [&str; 6] = [
    "host",
    "content-length",
    "content-type",
    "transfer-encoding",
    "connection",
    "proxy-authorization",
];

fn bad_address() -> Error {
    Error::new(Code::BadAddress)
}

fn parsed(text: &str) -> Result<Url> {
    let text = text.trim();
    // the address reader drops tabs and line breaks without a word
    if text.chars().any(char::is_control) {
        return Err(bad_address());
    }
    let url = Url::parse(text).map_err(|_| bad_address())?;
    if url.host().is_none() || !matches!(url.scheme(), "http" | "https") {
        return Err(bad_address());
    }
    Ok(url)
}

/// Whether the address leads to the computer Dayplait runs on.
pub fn is_this_computer(url: &Url) -> bool {
    match url.host() {
        Some(Host::Ipv4(ip)) => Ipv4Addr::is_loopback(&ip),
        Some(Host::Ipv6(ip)) => Ipv6Addr::is_loopback(&ip),
        // the name counts only if the computer really leads it to itself
        Some(Host::Domain("localhost")) => ("localhost", 0u16)
            .to_socket_addrs()
            .map(|addresses| {
                let mut addresses = addresses.peekable();
                addresses.peek().is_some() && addresses.all(|a| a.ip().is_loopback())
            })
            .unwrap_or(false),
        _ => false,
    }
}

/// Encrypted, or staying on this computer.
pub fn is_allowed(url: &Url) -> bool {
    match url.scheme() {
        "https" => url.host().is_some(),
        "http" => is_this_computer(url),
        _ => false,
    }
}

/// An address a person entered for a model service.
pub struct UserAddress(Url);

pub fn parse(text: &str) -> Result<UserAddress> {
    let url = parsed(text)?;
    // a part after # is never sent, so it could only be something kept by mistake
    if !is_allowed(&url) || url.fragment().is_some() {
        return Err(bad_address());
    }
    Ok(UserAddress(url))
}

impl UserAddress {
    /// The whole address. When [`Self::holds_secret`], it must be kept as a key is.
    pub fn url(&self) -> &Url {
        &self.0
    }

    pub fn is_this_computer(&self) -> bool {
        is_this_computer(&self.0)
    }

    /// Whether it has a user name or password, a query, or a part of its path that looks like a key.
    pub fn holds_secret(&self) -> bool {
        let url = &self.0;
        !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.path_segments().is_some_and(|mut parts| {
                parts.any(|part| {
                    part.chars().count() >= KEY_LENGTH
                        && part.chars().any(|c| c.is_ascii_alphabetic())
                        && part.chars().any(|c| c.is_ascii_digit())
                })
            })
    }

    /// Scheme, host and port: all that is ever shown of an address that may hold a key.
    pub fn server_name(&self) -> String {
        server_name(&self.0)
    }
}

pub fn server_name(url: &Url) -> String {
    let host = url.host_str().unwrap_or_default();
    match url.port() {
        Some(port) => format!("{}://{host}:{port}", url.scheme()),
        None => format!("{}://{host}", url.scheme()),
    }
}

/// A proxy: `http` or `https`, a host and a port, and nothing else.
pub fn proxy(text: &str) -> Result<Url> {
    let url = parsed(text)?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(bad_address());
    }
    Ok(url)
}

fn bad_header() -> Error {
    Error::new(Code::BadHeader)
}

fn is_header_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_HEADER_NAME
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b))
}

/// Checks the names of the extra headers of one model. `key_header` is the header that carries its
/// key or token, when it has one.
pub fn header_names(names: &[String], key_header: Option<&str>) -> Result<()> {
    if names.len() > MAX_HEADERS {
        return Err(bad_header());
    }
    for (index, name) in names.iter().enumerate() {
        let taken = |other: &str| name.eq_ignore_ascii_case(other);
        if !is_header_name(name)
            || OWN_HEADERS.iter().any(|own| taken(own))
            || key_header.is_some_and(taken)
            || names[..index].iter().any(|earlier| taken(earlier))
        {
            return Err(bad_header());
        }
    }
    Ok(())
}

/// A value on one line, of a limited length.
pub fn header_value(value: &str) -> Result<()> {
    if value.is_empty()
        || value.chars().count() > MAX_HEADER_VALUE
        || value.chars().any(char::is_control)
    {
        return Err(bad_header());
    }
    Ok(())
}
