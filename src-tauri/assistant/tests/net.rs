//! The shared connections: what is sent, time limits and cancelling (research.md R2, R3).

mod support;

use std::time::{Duration, Instant};

use dayplait_assistant::errors::{Code, Error};
use dayplait_assistant::net::{Failure, Net, Outgoing, Reply, Timeouts};
use support::fixtures::MARKER;
use support::mock::{self, End};
use tokio_util::sync::CancellationToken;

const SHORT: Duration = Duration::from_millis(300);
const LONG: Duration = Duration::from_secs(30);

fn quick() -> Timeouts {
    Timeouts {
        connect: LONG,
        idle: SHORT,
        whole: SHORT * 2,
        overall: SHORT * 5,
    }
}

fn post(url: &str) -> Outgoing {
    Outgoing::post(url.parse().unwrap(), b"{\"a\":1}".to_vec())
        .secret_header("authorization", MARKER)
        .unwrap()
}

/// Sends and reads the whole answer.
async fn fetch(
    net: &Net,
    url: &str,
    reply: Reply,
    cancel: &CancellationToken,
) -> Result<String, Failure> {
    let mut response = net.send(post(url), reply, cancel).await?;
    let mut body = Vec::new();
    while let Some(piece) = response.chunk(cancel).await? {
        body.extend_from_slice(&piece);
    }
    Ok(String::from_utf8(body).unwrap())
}

fn code(result: Result<String, Failure>) -> Code {
    let failure = result.expect_err("a failure");
    let said = format!("{failure:?} {failure}");
    assert!(
        !said.contains(MARKER) && !said.contains("127.0.0.1"),
        "{said}"
    );
    Error::from(failure).code
}

#[test]
fn the_time_limits_are_the_documented_ones() {
    let limits = Timeouts::default();
    assert_eq!(limits.connect, Duration::from_secs(10));
    assert_eq!(limits.idle, Duration::from_secs(60));
    assert_eq!(limits.whole, Duration::from_secs(180));
    assert_eq!(limits.overall, Duration::from_secs(300));
}

#[tokio::test]
async fn a_request_carries_only_what_it_was_given_and_a_generic_name() {
    let server = mock::Server::start(vec![mock::Reply::ok("fine")]);
    let net = Net::new(Timeouts::default()).unwrap();
    let body = fetch(
        &net,
        &server.url("/v1/messages"),
        Reply::Whole,
        &CancellationToken::new(),
    )
    .await;
    assert_eq!(body.unwrap(), "fine");
    let request = &server.received()[0];
    assert_eq!(
        (request.method.as_str(), request.path.as_str()),
        ("POST", "/v1/messages")
    );
    assert_eq!(request.body, b"{\"a\":1}");
    assert_eq!(request.header("user-agent"), Some("Dayplait"));
    let mut names: Vec<&str> = request.headers.iter().map(|(n, _)| n.as_str()).collect();
    names.sort_unstable();
    assert_eq!(
        names,
        [
            "accept",
            "authorization",
            "content-length",
            "host",
            "user-agent"
        ]
    );
}

#[tokio::test]
async fn an_error_status_is_returned_and_not_tried_again() {
    let server = mock::Server::start(vec![mock::Reply::new(503), mock::Reply::ok("second")]);
    let net = Net::new(Timeouts::default()).unwrap();
    let response = net
        .send(
            post(&server.url("/")),
            Reply::Whole,
            &CancellationToken::new(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 503);
    assert_eq!(server.received().len(), 1);
}

#[tokio::test]
async fn pieces_arrive_as_they_are_sent() {
    let server = mock::Server::start(vec![mock::Reply::new(200)
        .piece(Duration::ZERO, "one ")
        .piece(Duration::from_millis(100), "two ")
        .piece(Duration::from_millis(100), "three")]);
    let net = Net::new(quick()).unwrap();
    let body = fetch(
        &net,
        &server.url("/"),
        Reply::Streamed,
        &CancellationToken::new(),
    )
    .await;
    assert_eq!(body.unwrap(), "one two three");
}

#[tokio::test]
async fn a_streamed_reply_that_stalls_times_out() {
    for reply in [
        mock::Reply::ok("late").after(LONG),
        mock::Reply::new(200)
            .piece(Duration::ZERO, "one")
            .end(End::Hang(LONG)),
    ] {
        let server = mock::Server::start(vec![reply]);
        let net = Net::new(quick()).unwrap();
        let started = Instant::now();
        let result = fetch(
            &net,
            &server.url("/"),
            Reply::Streamed,
            &CancellationToken::new(),
        )
        .await;
        assert_eq!(code(result), Code::Timeout);
        assert!(started.elapsed() < LONG / 2);
    }
}

#[tokio::test]
async fn a_whole_reply_may_be_slower_to_start_but_not_without_limit() {
    let server = mock::Server::start(vec![
        mock::Reply::ok("slow").after(SHORT + SHORT / 3),
        mock::Reply::ok("never").after(LONG),
    ]);
    let net = Net::new(quick()).unwrap();
    let cancel = CancellationToken::new();
    let body = fetch(&net, &server.url("/"), Reply::Whole, &cancel).await;
    assert_eq!(body.unwrap(), "slow", "longer than the wait between pieces");
    assert_eq!(
        code(fetch(&net, &server.url("/"), Reply::Whole, &cancel).await),
        Code::Timeout
    );
}

#[tokio::test]
async fn no_request_lasts_longer_than_the_overall_limit() {
    let mut reply = mock::Reply::new(200);
    for _ in 0..100 {
        reply = reply.piece(SHORT / 2, "x");
    }
    let server = mock::Server::start(vec![reply]);
    let net = Net::new(quick()).unwrap();
    let started = Instant::now();
    let result = fetch(
        &net,
        &server.url("/"),
        Reply::Streamed,
        &CancellationToken::new(),
    )
    .await;
    assert_eq!(code(result), Code::Timeout);
    assert!(started.elapsed() < SHORT * 12);
}

#[tokio::test]
async fn cancelling_stops_within_a_second() {
    for reply in [
        mock::Reply::ok("late").after(LONG),
        mock::Reply::new(200)
            .piece(Duration::ZERO, "one")
            .end(End::Hang(LONG)),
    ] {
        let server = mock::Server::start(vec![reply]);
        let net = Net::new(Timeouts::default()).unwrap();
        let cancel = CancellationToken::new();
        let stop = cancel.clone();
        tokio::spawn(async move {
            tokio::time::sleep(SHORT).await;
            stop.cancel();
        });
        let started = Instant::now();
        let result = fetch(&net, &server.url("/"), Reply::Streamed, &cancel).await;
        assert_eq!(code(result), Code::Cancelled);
        assert!(started.elapsed() < SHORT + Duration::from_secs(1));
    }
}

#[tokio::test]
async fn nothing_is_sent_once_cancelled() {
    let server = mock::Server::start(vec![mock::Reply::ok("x")]);
    let net = Net::new(Timeouts::default()).unwrap();
    let cancel = CancellationToken::new();
    cancel.cancel();
    let result = fetch(&net, &server.url("/"), Reply::Whole, &cancel).await;
    assert_eq!(code(result), Code::Cancelled);
    assert!(server.received().is_empty());
}

#[tokio::test]
async fn a_cut_reply_is_a_failure_not_a_short_answer() {
    let server = mock::Server::start(vec![mock::Reply::new(200)
        .piece(Duration::ZERO, "half")
        .end(End::Cut)]);
    let net = Net::new(Timeouts::default()).unwrap();
    let result = fetch(
        &net,
        &server.url("/"),
        Reply::Streamed,
        &CancellationToken::new(),
    )
    .await;
    assert_eq!(code(result), Code::StreamBroken);
}

#[tokio::test]
async fn an_answer_too_large_to_be_a_reply_is_refused() {
    let big = "x".repeat(1024 * 1024);
    let mut reply = mock::Reply::new(200);
    for _ in 0..10 {
        reply = reply.piece(Duration::ZERO, &big);
    }
    let server = mock::Server::start(vec![reply]);
    let net = Net::new(Timeouts::default()).unwrap();
    let result = fetch(
        &net,
        &server.url("/"),
        Reply::Streamed,
        &CancellationToken::new(),
    )
    .await;
    assert_eq!(code(result), Code::Service);
}

/// A server on this computer whose certificate nothing trusts. Says whether any request got through.
async fn untrusted_server() -> (String, tokio::task::JoinHandle<bool>) {
    use tokio::io::AsyncReadExt;
    use tokio_rustls::rustls::pki_types::{PrivateKeyDer, PrivatePkcs8KeyDer};
    use tokio_rustls::rustls::{crypto::ring, ServerConfig};

    let made = rcgen::generate_simple_self_signed(vec!["127.0.0.1".to_owned()]).unwrap();
    let key = PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(made.signing_key.serialize_der()));
    let config = ServerConfig::builder_with_provider(ring::default_provider().into())
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![made.cert.der().clone()], key)
        .unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("https://{}/v1", listener.local_addr().unwrap());
    let acceptor = tokio_rustls::TlsAcceptor::from(std::sync::Arc::new(config));
    let got_through = tokio::spawn(async move {
        let (stream, _) = listener.accept().await.unwrap();
        match acceptor.accept(stream).await {
            Ok(mut secured) => secured.read(&mut [0; 64]).await.is_ok_and(|n| n > 0),
            Err(_) => false,
        }
    });
    (address, got_through)
}

#[tokio::test]
async fn a_certificate_that_is_not_trusted_is_refused_and_nothing_is_sent() {
    let (address, got_through) = untrusted_server().await;
    let net = Net::new(Timeouts::default()).unwrap();
    let result = fetch(&net, &address, Reply::Whole, &CancellationToken::new()).await;
    assert!(matches!(result, Err(Failure::Network(_))), "{result:?}");
    assert!(
        !got_through.await.unwrap(),
        "the request and its key stayed here"
    );
}
