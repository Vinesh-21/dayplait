//! Addresses, headers and redirects (FR-003, FR-047, research.md R3).

mod support;

use dayplait_assistant::errors::Code;
use dayplait_assistant::net::address::{self, header_names, header_value};
use dayplait_assistant::net::{Net, Outgoing, Reply, Timeouts};
use support::fixtures::MARKER;
use support::mock;
use tokio_util::sync::CancellationToken;

#[test]
fn https_is_required_except_to_this_computer() {
    for ok in [
        "https://example.com",
        "https://example.com:8443/v1",
        "HTTPS://Example.com",
        "  https://example.com  ",
        "http://localhost:11434",
        "http://127.0.0.1",
        "http://127.8.9.10:4000/v1",
        "http://[::1]:8080",
    ] {
        assert!(address::parse(ok).is_ok(), "{ok}");
    }
    for bad in [
        "",
        "example.com",
        "http://example.com",
        "http://192.168.1.10",
        "http://10.0.0.1",
        "http://0.0.0.0",
        "http://localhost.example.com",
        "http://127.0.0.1.example.com",
        "http://[::ffff:192.168.1.1]",
        "ftp://example.com",
        "file:///etc/hosts",
        "https://",
        "https://exa mple.com",
        "https://example.com/a\nb",
        "https://example.com/v1#key",
    ] {
        let result = address::parse(bad).map(|_| ());
        assert_eq!(result.map_err(|e| e.code), Err(Code::BadAddress), "{bad:?}");
    }
}

#[test]
fn this_computer_is_recognised() {
    for (text, here) in [
        ("http://localhost", true),
        ("https://127.0.0.1", true),
        ("http://127.1", true),
        ("https://[::1]", true),
        ("https://example.com", false),
        ("https://localhost.example.com", false),
    ] {
        assert_eq!(
            address::parse(text).unwrap().is_this_computer(),
            here,
            "{text}"
        );
    }
}

#[test]
fn addresses_that_appear_to_hold_a_key_are_recognised() {
    for secret in [
        "https://user:pass@example.com/v1",
        "https://token@example.com/v1",
        "https://example.com/v1?api-key=abc",
        "https://example.com/v1?",
        "https://example.com/k/AbCdEf0123456789abcdef01/v1",
        "https://example.com/proj123456789012345678901234",
    ] {
        assert!(address::parse(secret).unwrap().holds_secret(), "{secret}");
    }
    for plain in [
        "https://example.com/v1",
        "https://example.com/openai/deployments/",
        // 23 characters, or only letters, or only digits
        "https://example.com/abcdefghij0123456789abc",
        "https://example.com/abcdefghijklmnopqrstuvwxyz",
        "https://example.com/012345678901234567890123456789",
        "https://a-very-long-server-name-with-1234567890.example.com/v1",
    ] {
        assert!(!address::parse(plain).unwrap().holds_secret(), "{plain}");
    }
}

#[test]
fn only_the_server_name_is_shown() {
    let shown = |text: &str| address::parse(text).unwrap().server_name();
    assert_eq!(
        shown("https://user:pass@Example.com:443/k/secret?x=1"),
        "https://example.com"
    );
    assert_eq!(
        shown("https://example.com:8443/v1"),
        "https://example.com:8443"
    );
    assert_eq!(shown("http://[::1]:80/v1"), "http://[::1]");
}

#[test]
fn a_refused_address_is_not_repeated() {
    let error = address::parse(&format!("http://example.com/{MARKER}?key={MARKER}"))
        .map(|_| ())
        .unwrap_err();
    assert!(!format!("{error:?}").contains(MARKER));
}

#[test]
fn proxy_addresses() {
    for ok in [
        "http://proxy.example.com:8080",
        "https://proxy.example.com",
        "http://10.0.0.1:3128/",
    ] {
        assert!(address::proxy(ok).is_ok(), "{ok}");
    }
    for bad in [
        "proxy.example.com:8080",
        "socks5://proxy.example.com",
        "http://user@proxy.example.com",
        "http://proxy.example.com/path",
        "http://proxy.example.com/?a",
    ] {
        assert!(address::proxy(bad).is_err(), "{bad}");
    }
}

#[test]
fn refused_header_names() {
    let check = |names: &[&str], carries_key: bool| {
        let names: Vec<String> = names.iter().map(|n| (*n).to_owned()).collect();
        header_names(&names, carries_key.then_some("authorization")).map_err(|e| e.code)
    };
    for name in [
        "Host",
        "content-length",
        "Content-Type",
        "TRANSFER-ENCODING",
        "Connection",
        "Proxy-Authorization",
        "",
        "x team",
        "x:team",
        "x\r\nteam",
        "é",
        &"x".repeat(101),
    ] {
        assert_eq!(check(&[name], false), Err(Code::BadHeader), "{name:?}");
    }
    assert_eq!(check(&["Authorization"], true), Err(Code::BadHeader));
    assert_eq!(check(&["Authorization"], false), Ok(()));
    assert_eq!(check(&["x-team", "X-TEAM"], false), Err(Code::BadHeader));
    let ten: Vec<String> = (0..10).map(|n| format!("x-{n}")).collect();
    assert!(header_names(&ten, None).is_ok());
    let eleven: Vec<String> = (0..11).map(|n| format!("x-{n}")).collect();
    assert!(header_names(&eleven, None).is_err());
}

#[test]
fn refused_header_values() {
    for value in [
        "",
        "a\r\nHost: evil",
        "a\nb",
        "a\u{0}b",
        "a\u{7f}",
        &"v".repeat(2001),
    ] {
        assert_eq!(
            header_value(value).map_err(|e| e.code),
            Err(Code::BadHeader),
            "{value:?}"
        );
    }
    for value in [
        "blue",
        "Bearer abc.def-ghi",
        "tab-free value with spaces",
        &"v".repeat(2000),
    ] {
        assert!(header_value(value).is_ok(), "{value:?}");
    }
}

fn get(url: &str) -> Outgoing {
    Outgoing::get(url.parse().unwrap())
        .secret_header("x-api-key", MARKER)
        .unwrap()
}

#[tokio::test]
async fn no_redirect_is_followed_and_no_key_goes_to_another_host() {
    let elsewhere = mock::Server::start(vec![mock::Reply::ok("taken")]);
    for status in [301, 302, 303, 307, 308] {
        let provider = mock::Server::start(vec![
            mock::Reply::new(status).header("Location", &elsewhere.url("/steal"))
        ]);
        let net = Net::new(Timeouts::default()).unwrap();
        for reply in [Reply::Streamed, Reply::Whole] {
            let response = net
                .send(get(&provider.url("/v1")), reply, &CancellationToken::new())
                .await;
            if reply == Reply::Streamed {
                assert_eq!(response.unwrap().status(), status);
            }
        }
        assert_eq!(provider.received()[0].header("x-api-key"), Some(MARKER));
    }
    assert!(
        elsewhere.received().is_empty(),
        "nothing reached the other host"
    );
}

#[tokio::test]
async fn an_unencrypted_address_elsewhere_is_never_contacted() {
    let net = Net::new(Timeouts::default()).unwrap();
    let error = net
        .send(
            get("http://example.invalid/v1"),
            Reply::Streamed,
            &CancellationToken::new(),
        )
        .await
        .map(|_| ())
        .unwrap_err();
    assert_eq!(
        dayplait_assistant::errors::Error::from(error).code,
        Code::BadAddress
    );
}
