//! What a failed connection means, in the words of FR-056 (contracts/network.md "Diagnosis").
//!
//! The reading looks only at the kind of failure, never at an address, a header or what the
//! service said, and what it returns holds only fixed text.

use super::probe::Probe;
use super::proxy::Route;
use super::Failure;
use crate::errors::{Code, Error};

/// Everything the library says about a failure, in lower case, for looking things up in. Never
/// shown.
fn chain(error: &reqwest::Error) -> String {
    let mut said = error.to_string();
    let mut next = std::error::Error::source(error);
    while let Some(cause) = next {
        said.push_str(" | ");
        said.push_str(&cause.to_string());
        next = cause.source();
    }
    said.to_lowercase()
}

fn any(said: &str, words: &[&str]) -> bool {
    words.iter().any(|word| said.contains(word))
}

/// The error for a failure to connect or to carry on, knowing how the request was sent.
pub fn failure(failure: Failure, route: &Route) -> Error {
    let Failure::Network(error) = &failure else {
        return failure.into();
    };
    let said = chain(error);
    let proxied = route.proxy.is_some();
    // the certificate was not trusted: the first thing to look at, behind a proxy or not
    if any(
        &said,
        &[
            "invalid peer certificate",
            "certificate verify failed",
            "unknownissuer",
            "unknown issuer",
            "self signed",
            "self-signed",
            "certificate is not trusted",
            "certificate has expired",
            "certificate expired",
        ],
    ) {
        return Error::new(Code::Certificate);
    }
    if proxied {
        if said.contains("proxy authorization required") {
            return Error::new(Code::ProxyAuth);
        }
        if any(
            &said,
            &[
                "tunnel error: unsuccessful",
                "tunnel error: unexpected end of file",
                "connection reset",
                "connection aborted",
                "broken pipe",
                "unexpected eof",
                "unexpected end of file",
                "close_notify",
            ],
        ) {
            return Error::new(Code::Blocked);
        }
        if error.is_connect() {
            return Error::new(Code::ProxyUnreachable);
        }
    }
    failure.into()
}

/// A login the proxy wants and Dayplait cannot give.
pub fn windows_login() -> Error {
    Error {
        code: Code::ProxyAuth,
        message: "The proxy asks for a Windows-style login (NTLM or Kerberos), which Dayplait cannot do itself.".to_owned(),
        next: "Run a forwarder such as Cntlm on this computer and enter its address as the proxy. Where that cannot be installed, this kind of proxy is not supported: ask your IT staff for an exception for this address, or for a company AI gateway.".to_owned(),
    }
}

/// What a probe of the proxy means; nothing if the connection may go on.
pub fn probed(probe: &Probe) -> Option<Error> {
    match probe {
        Probe::Open | Probe::Unchecked => None,
        Probe::LoginNeeded { ordinary, windows } if *windows && !*ordinary => Some(windows_login()),
        Probe::LoginNeeded { .. } => Some(Error::new(Code::ProxyAuth)),
        Probe::Refused(_) | Probe::Dropped => Some(Error::new(Code::Blocked)),
        Probe::Unreachable => Some(Error::new(Code::ProxyUnreachable)),
        Probe::TimedOut => Some(Error::new(Code::Timeout)),
        Probe::Cancelled => Some(Error::new(Code::Cancelled)),
    }
}
