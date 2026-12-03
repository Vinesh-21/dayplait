//! A proxy for tests, in the ways company proxies behave: it needs a login, or only a Windows-style
//! one; it refuses an address, closes the connection, holds replies back, or inspects secure
//! connections and answers for the service itself, with a page of its own if it likes.
//!
//! It knows only the destinations it is told of: `provider.test:443` leads to a pretend service on
//! this computer.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rustls::{ServerConnection, StreamOwned};

use super::certs::Authority;
use super::mock::{self, Log, Replies, Reply};

#[derive(Clone)]
pub enum Mode {
    /// Opens the tunnel.
    Open,
    /// Wants this user name and password (basic) before it opens the tunnel.
    Login(String, String),
    /// Wants a login of the Windows kind, and offers no other.
    WindowsOnly,
    /// Answers the request for a tunnel with this status.
    Refuse(u16),
    /// Closes the connection without a word.
    Close,
    /// Opens the tunnel and holds the service's reply back this long before passing it on.
    Hold(Duration),
    /// Opens a tunnel to itself, presents a certificate of this authority, and answers for the
    /// destination with these replies.
    Inspect(Arc<Authority>, Vec<Reply>),
}

/// What the proxy was asked to connect to.
#[derive(Clone, Debug)]
pub struct Asked {
    pub target: String,
    /// What it was given as a login, if anything.
    pub authorization: Option<String>,
}

pub struct Proxy {
    /// `host:port`, to be written as `http://` followed by it.
    pub address: String,
    asked: Arc<Mutex<Vec<Asked>>>,
    /// What the proxy inspecting connections was asked, as a service would be.
    pub inspected: Log,
}

impl Proxy {
    /// `routes` says where each `host:port` really leads.
    pub fn start(mode: Mode, routes: HashMap<String, SocketAddr>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a free port on this computer");
        let address = listener.local_addr().unwrap().to_string();
        let asked: Arc<Mutex<Vec<Asked>>> = Arc::default();
        let inspected: Log = Arc::default();
        let (log, seen) = (asked.clone(), inspected.clone());
        let replies: Replies = Arc::new(Mutex::new(
            match &mode {
                Mode::Inspect(_, replies) => replies.clone(),
                _ => Vec::new(),
            }
            .into_iter(),
        ));
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (mode, routes, log, seen, replies) = (
                    mode.clone(),
                    routes.clone(),
                    log.clone(),
                    seen.clone(),
                    replies.clone(),
                );
                std::thread::spawn(move || handle(stream, &mode, &routes, &log, &seen, &replies));
            }
        });
        Self {
            address,
            asked,
            inspected,
        }
    }

    pub fn url(&self) -> String {
        format!("http://{}", self.address)
    }

    pub fn asked(&self) -> Vec<Asked> {
        self.asked.lock().unwrap().clone()
    }
}

fn answer(stream: &mut TcpStream, status: &str, headers: &[&str]) {
    let mut text = format!("HTTP/1.1 {status}\r\n");
    for header in headers {
        text.push_str(header);
        text.push_str("\r\n");
    }
    text.push_str("Content-Length: 0\r\n\r\n");
    let _ = stream.write_all(text.as_bytes());
    let _ = stream.flush();
}

/// A user and password as a basic login is written.
fn basic(user: &str, password: &str) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bytes = format!("{user}:{password}").into_bytes();
    let mut out = String::from("Basic ");
    for group in bytes.chunks(3) {
        let [a, b, c] = [0, 1, 2].map(|i| group.get(i).copied().unwrap_or(0));
        let n = (u32::from(a) << 16) | (u32::from(b) << 8) | u32::from(c);
        for i in 0..4 {
            out.push(if i <= group.len() {
                ALPHABET[(n >> (18 - 6 * i) & 63) as usize] as char
            } else {
                '='
            });
        }
    }
    out
}

fn handle(
    stream: TcpStream,
    mode: &Mode,
    routes: &HashMap<String, SocketAddr>,
    log: &Arc<Mutex<Vec<Asked>>>,
    seen: &Log,
    replies: &Replies,
) {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let target = line
        .split_whitespace()
        .nth(1)
        .unwrap_or_default()
        .to_owned();
    let mut authorization = None;
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).unwrap_or(0) == 0 {
            return;
        }
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            if name.eq_ignore_ascii_case("proxy-authorization") {
                authorization = Some(value.trim().to_owned());
            }
        }
    }
    log.lock().unwrap().push(Asked {
        target: target.clone(),
        authorization: authorization.clone(),
    });
    let mut client = reader.into_inner();
    match mode {
        Mode::Close => return,
        Mode::Refuse(status) => return answer(&mut client, &format!("{status} Refused"), &[]),
        Mode::WindowsOnly => {
            return answer(
                &mut client,
                "407 Proxy Authentication Required",
                &["Proxy-Authenticate: Negotiate", "Proxy-Authenticate: NTLM"],
            )
        }
        Mode::Login(user, password)
            if authorization.as_deref() != Some(basic(user, password).as_str()) =>
        {
            return answer(
                &mut client,
                "407 Proxy Authentication Required",
                &["Proxy-Authenticate: Basic realm=\"company\""],
            );
        }
        _ => {}
    }
    if let Mode::Inspect(authority, _) = mode {
        let host = target.split(':').next().unwrap_or_default();
        answer_connect(&mut client);
        let Ok(connection) = ServerConnection::new(authority.server(host)) else {
            return;
        };
        mock::serve(StreamOwned::new(connection, client), replies, seen);
        return;
    }
    let Some(destination) = routes.get(&target) else {
        return answer(&mut client, "502 Bad Gateway", &[]);
    };
    let Ok(upstream) = TcpStream::connect(destination) else {
        return answer(&mut client, "502 Bad Gateway", &[]);
    };
    answer_connect(&mut client);
    let hold = match mode {
        Mode::Hold(wait) => *wait,
        _ => Duration::ZERO,
    };
    tunnel(client, upstream, hold);
}

fn answer_connect(client: &mut TcpStream) {
    let _ = client.write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n");
    let _ = client.flush();
}

/// Passes bytes both ways until either side closes.
fn tunnel(client: TcpStream, upstream: TcpStream, hold: Duration) {
    let (Ok(mut from_client), Ok(mut to_client)) = (client.try_clone(), client.try_clone()) else {
        return;
    };
    let (Ok(mut to_upstream), Ok(mut from_upstream)) = (upstream.try_clone(), upstream.try_clone())
    else {
        return;
    };
    let up = std::thread::spawn(move || {
        let _ = std::io::copy(&mut from_client, &mut to_upstream);
        let _ = to_upstream.shutdown(std::net::Shutdown::Write);
    });
    let mut buffer = [0u8; 8192];
    let mut held = false;
    while let Ok(n) = from_upstream.read(&mut buffer) {
        if n == 0 {
            break;
        }
        if !held {
            std::thread::sleep(hold);
            held = true;
        }
        if to_client.write_all(&buffer[..n]).is_err() {
            break;
        }
        let _ = to_client.flush();
    }
    let _ = client.shutdown(std::net::Shutdown::Both);
    let _ = up.join();
}
