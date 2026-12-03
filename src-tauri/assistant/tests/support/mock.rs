//! A pretend model provider (or other web service) on this computer that answers as scripted: in
//! pieces, late, cut off or not at all. It records what it was asked.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rustls::{ServerConfig, ServerConnection, StreamOwned};

#[derive(Clone, Debug)]
pub struct Piece {
    pub after: Duration,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Copy, Debug)]
pub enum End {
    Complete,
    /// The connection closes before the reply is finished.
    Cut,
    /// Nothing more is sent, and the connection stays open this long.
    Hang(Duration),
}

#[derive(Clone, Debug)]
pub struct Reply {
    /// How long before the first line of the reply.
    pub after: Duration,
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub pieces: Vec<Piece>,
    pub end: End,
}

impl Reply {
    pub fn new(status: u16) -> Self {
        Self {
            after: Duration::ZERO,
            status,
            headers: Vec::new(),
            pieces: Vec::new(),
            end: End::Complete,
        }
    }

    pub fn ok(body: &str) -> Self {
        Self::new(200).piece(Duration::ZERO, body)
    }

    pub fn header(mut self, name: &str, value: &str) -> Self {
        self.headers.push((name.to_owned(), value.to_owned()));
        self
    }

    pub fn piece(mut self, after: Duration, text: &str) -> Self {
        self.pieces.push(Piece {
            after,
            bytes: text.as_bytes().to_vec(),
        });
        self
    }

    /// A piece that need not be whole characters.
    pub fn bytes(mut self, after: Duration, bytes: &[u8]) -> Self {
        self.pieces.push(Piece {
            after,
            bytes: bytes.to_vec(),
        });
        self
    }

    pub fn after(mut self, wait: Duration) -> Self {
        self.after = wait;
        self
    }

    pub fn end(mut self, end: End) -> Self {
        self.end = end;
        self
    }
}

#[derive(Clone, Debug)]
pub struct Received {
    pub method: String,
    pub path: String,
    /// Names in lower case.
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Received {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, value)| value.as_str())
    }
}

pub struct Server {
    /// Such as `http://127.0.0.1:50000`.
    pub address: String,
    received: Arc<Mutex<Vec<Received>>>,
}

/// The replies still to be given, and what was asked.
pub type Replies = Arc<Mutex<std::vec::IntoIter<Reply>>>;
pub type Log = Arc<Mutex<Vec<Received>>>;

impl Server {
    /// Starts a server that gives these replies in order, then status 599.
    pub fn start(replies: Vec<Reply>) -> Self {
        Self::run(replies, None)
    }

    /// The same, behind a secure connection with this certificate.
    pub fn start_secure(replies: Vec<Reply>, certificate: Arc<ServerConfig>) -> Self {
        Self::run(replies, Some(certificate))
    }

    fn run(replies: Vec<Reply>, certificate: Option<Arc<ServerConfig>>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a free port on this computer");
        let local = listener.local_addr().unwrap();
        let address = format!(
            "{}://{local}",
            if certificate.is_some() {
                "https"
            } else {
                "http"
            }
        );
        let received: Log = Arc::default();
        let replies: Replies = Arc::new(Mutex::new(replies.into_iter()));
        let log = received.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (log, replies, certificate) =
                    (log.clone(), replies.clone(), certificate.clone());
                std::thread::spawn(move || match certificate {
                    None => serve(stream, &replies, &log),
                    Some(config) => {
                        if let Ok(connection) = ServerConnection::new(config) {
                            serve(StreamOwned::new(connection, stream), &replies, &log);
                        }
                    }
                });
            }
        });
        Self { address, received }
    }

    pub fn url(&self, path: &str) -> String {
        format!("{}{path}", self.address)
    }

    /// Where it listens.
    pub fn socket(&self) -> std::net::SocketAddr {
        self.address
            .split("://")
            .nth(1)
            .and_then(|rest| rest.parse().ok())
            .expect("an address on this computer")
    }

    pub fn received(&self) -> Vec<Received> {
        self.received.lock().unwrap().clone()
    }
}

/// Reads one request from the connection and answers it from the replies.
pub fn serve<S: Read + Write>(stream: S, replies: &Replies, log: &Log) {
    let mut reader = BufReader::new(stream);
    if let Some(request) = read_request(&mut reader) {
        log.lock().unwrap().push(request);
        let next = replies.lock().unwrap().next();
        // a client that has gone away is expected in some tests
        let _ = answer(reader.into_inner(), next.unwrap_or_else(|| Reply::new(599)));
    }
}

fn read_request<S: Read>(reader: &mut BufReader<S>) -> Option<Received> {
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_owned();
    let path = parts.next()?.to_owned();
    let mut headers = Vec::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        let (name, value) = line.split_once(':')?;
        headers.push((name.to_ascii_lowercase(), value.trim().to_owned()));
    }
    let length = headers
        .iter()
        .find(|(name, _)| name == "content-length")
        .and_then(|(_, value)| value.parse::<usize>().ok())
        .unwrap_or(0);
    let mut body = vec![0; length.min(4 * 1024 * 1024)];
    reader.read_exact(&mut body).ok()?;
    Some(Received {
        method,
        path,
        headers,
        body,
    })
}

fn answer<S: Write>(mut stream: S, reply: Reply) -> std::io::Result<()> {
    std::thread::sleep(reply.after);
    let mut head = format!(
        "HTTP/1.1 {} Scripted\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n",
        reply.status
    );
    for (name, value) in &reply.headers {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    stream.write_all(format!("{head}\r\n").as_bytes())?;
    stream.flush()?;
    for piece in reply.pieces {
        std::thread::sleep(piece.after);
        if piece.bytes.is_empty() {
            continue;
        }
        stream.write_all(format!("{:x}\r\n", piece.bytes.len()).as_bytes())?;
        stream.write_all(&piece.bytes)?;
        stream.write_all(b"\r\n")?;
        stream.flush()?;
    }
    match reply.end {
        End::Complete => stream.write_all(b"0\r\n\r\n")?,
        End::Cut => {}
        End::Hang(time) => std::thread::sleep(time),
    }
    stream.flush()
}
