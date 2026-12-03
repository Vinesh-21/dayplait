//! Asks a proxy to open a tunnel and reads how it answers, so that a login that is needed, one
//! that is refused and a Windows-style login (NTLM or Kerberos, which Dayplait cannot do itself)
//! can be told apart (FR-052, research.md R15).
//!
//! Only a proxy reached without encryption can be asked; for the others the connection itself
//! tells what it can.

use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_util::sync::CancellationToken;
use url::Url;

use super::b64;
use super::proxy::Login;

const MAX_HEAD: usize = 16 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Probe {
    /// The proxy opens the tunnel, with the login given if any.
    Open,
    /// It asks for a login: for the ordinary kind, or only for a Windows-style one.
    LoginNeeded {
        ordinary: bool,
        windows: bool,
    },
    /// It refused with this status.
    Refused(u16),
    /// It closed the connection, or sent something else.
    Dropped,
    /// Its name or port could not be reached.
    Unreachable,
    TimedOut,
    Cancelled,
    /// Not asked: a proxy reached with encryption.
    Unchecked,
}

/// What a head of headers says about the logins on offer.
fn offers(head: &str) -> (bool, bool) {
    let (mut ordinary, mut windows) = (false, false);
    for line in head.lines() {
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        if !name.trim().eq_ignore_ascii_case("proxy-authenticate") {
            continue;
        }
        let scheme = value
            .split_whitespace()
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase();
        match scheme.as_str() {
            "basic" => ordinary = true,
            "ntlm" | "negotiate" | "kerberos" => windows = true,
            _ => {}
        }
    }
    (ordinary, windows)
}

pub async fn probe(
    proxy: &Url,
    target: &Url,
    login: Option<&Login>,
    wait: Duration,
    cancel: &CancellationToken,
) -> Probe {
    if proxy.scheme() != "http" {
        return Probe::Unchecked;
    }
    let (Some(host), Some(port)) = (proxy.host_str(), proxy.port_or_known_default()) else {
        return Probe::Unreachable;
    };
    let work = async {
        let mut stream = match TcpStream::connect((host.trim_matches(['[', ']']), port)).await {
            Ok(stream) => stream,
            Err(_) => return Probe::Unreachable,
        };
        let (Some(name), Some(destination)) = (target.host_str(), target.port_or_known_default())
        else {
            return Probe::Dropped;
        };
        let mut request = format!(
            "CONNECT {name}:{destination} HTTP/1.1\r\nHost: {name}:{destination}\r\nUser-Agent: Dayplait\r\n"
        );
        if let Some(login) = login {
            let pair = format!("{}:{}", login.user.expose(), login.password.expose());
            request.push_str(&format!(
                "Proxy-Authorization: Basic {}\r\n",
                b64::encode(pair.as_bytes())
            ));
        }
        request.push_str("\r\n");
        if stream.write_all(request.as_bytes()).await.is_err() {
            return Probe::Dropped;
        }
        let mut head = Vec::new();
        let mut buffer = [0u8; 1024];
        while !head.windows(4).any(|window| window == b"\r\n\r\n") {
            match stream.read(&mut buffer).await {
                Ok(0) | Err(_) => return Probe::Dropped,
                Ok(n) => head.extend_from_slice(&buffer[..n]),
            }
            if head.len() > MAX_HEAD {
                return Probe::Dropped;
            }
        }
        let head = String::from_utf8_lossy(&head).into_owned();
        let status = head
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .and_then(|code| code.parse::<u16>().ok());
        match status {
            Some(200) => Probe::Open,
            Some(407) => {
                let (ordinary, windows) = offers(&head);
                Probe::LoginNeeded { ordinary, windows }
            }
            Some(other) => Probe::Refused(other),
            None => Probe::Dropped,
        }
    };
    tokio::select! {
        biased;
        () = cancel.cancelled() => Probe::Cancelled,
        outcome = tokio::time::timeout(wait, work) => outcome.unwrap_or(Probe::TimedOut),
    }
}

#[cfg(test)]
mod tests {
    use super::offers;

    #[test]
    fn the_logins_on_offer_are_told_apart() {
        let head = |lines: &[&str]| format!("HTTP/1.1 407 X\r\n{}\r\n\r\n", lines.join("\r\n"));
        assert_eq!(
            offers(&head(&["Proxy-Authenticate: Basic realm=\"a\""])),
            (true, false)
        );
        assert_eq!(
            offers(&head(&[
                "proxy-authenticate: NTLM",
                "Proxy-Authenticate: Negotiate"
            ])),
            (false, true)
        );
        assert_eq!(
            offers(&head(&[
                "Proxy-Authenticate: Negotiate",
                "Proxy-Authenticate: Basic"
            ])),
            (true, true)
        );
        assert_eq!(offers(&head(&["Content-Length: 0"])), (false, false));
    }
}
