//! Which proxy a destination goes through, and where that choice came from (FR-050, FR-051,
//! FR-055; contracts/network.md "Choosing the proxy").
//!
//! The choice is a plain function of what it is given, so that every step can be tested with
//! settings made up by the test.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use serde::Serialize;
use url::{Host, Url};

use super::address;
use crate::errors::{Code, Error, Result};
use crate::secrets::env::Variables;
use crate::secrets::Secret;

/// What the computer itself says about proxies. Read by [`super::system_proxy`].
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Computer {
    /// The proxy for encrypted connections, as `host:port` or an address.
    pub fixed: Option<String>,
    /// Addresses that go direct when the computer supplies the proxy.
    pub exclusions: Vec<String>,
    /// A configuration script, which is never run.
    pub script: Option<String>,
    /// Automatic detection is on, which is never done.
    pub detection: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    App,
    Environment,
    Computer,
    None,
}

impl Source {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::App => "app",
            Self::Environment => "environment",
            Self::Computer => "computer",
            Self::None => "none",
        }
    }
}

/// A proxy login. It cannot be printed.
#[derive(Clone)]
pub struct Login {
    pub user: Secret,
    pub password: Secret,
}

/// The way to one destination.
#[derive(Clone)]
pub struct Route {
    pub proxy: Option<Url>,
    pub source: Source,
    /// Said with the test's result: why no proxy, which variable, what was not done.
    pub note: Option<String>,
    /// A login that came with the proxy where it was set (an environment variable).
    pub login: Option<Login>,
}

impl Route {
    /// No proxy.
    pub fn direct() -> Self {
        Self {
            proxy: None,
            source: Source::None,
            note: None,
            login: None,
        }
    }

    /// The proxy's server, for showing: never its login.
    pub fn server(&self) -> Option<String> {
        self.proxy.as_ref().map(address::server_name)
    }
}

/// Reads a proxy as people write it, with or without `http://`, and with a login in it.
pub fn read_proxy(text: &str) -> Option<(Url, Option<Login>)> {
    let text = text.trim();
    if text.is_empty() {
        return None;
    }
    let with_scheme = if text.contains("://") {
        text.to_owned()
    } else {
        format!("http://{text}")
    };
    let mut url = Url::parse(&with_scheme).ok()?;
    let decode = |part: &str| {
        percent_decode(part)
            .filter(|decoded| !decoded.is_empty())
            .map(Secret::new)
    };
    let login = match (decode(url.username()), url.password().and_then(decode)) {
        (Some(user), Some(password)) => Some(Login { user, password }),
        _ => None,
    };
    url.set_username("").ok()?;
    url.set_password(None).ok()?;
    if url.path().is_empty() {
        url.set_path("/");
    }
    let url = address::proxy(url.as_str()).ok()?;
    Some((url, login))
}

fn percent_decode(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at] == b'%' {
            let hex = text.get(at + 1..at + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            at += 3;
        } else {
            out.push(bytes[at]);
            at += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Whether `host` (and `port`) is covered by one of the patterns. The patterns are those of
/// `NO_PROXY`, or those of a computer's exception list: `*`, a name or a name with a dot in front
/// (and so its subdomains), `*.name`, a prefix ending in `*` such as `10.*`, `<local>` for names
/// with no dot, an address range such as `10.0.0.0/8`, and any of them followed by `:port`.
pub fn excluded(url: &Url, patterns: &[String]) -> bool {
    let Some(host) = url.host() else {
        return false;
    };
    let name = match &host {
        Host::Domain(name) => name.to_ascii_lowercase(),
        Host::Ipv4(ip) => ip.to_string(),
        Host::Ipv6(ip) => ip.to_string(),
    };
    let port = url.port_or_known_default();
    patterns
        .iter()
        .map(|pattern| pattern.trim().to_ascii_lowercase())
        .filter(|pattern| !pattern.is_empty())
        .any(|pattern| matches_pattern(&name, &host, port, &pattern))
}

fn matches_pattern(name: &str, host: &Host<&str>, port: Option<u16>, pattern: &str) -> bool {
    if pattern == "*" {
        return true;
    }
    if pattern == "<local>" {
        return !name.contains('.') && !name.contains(':');
    }
    // a range of addresses
    if let Some((range, bits)) = pattern.split_once('/') {
        return match (range.parse::<IpAddr>(), bits.parse::<u32>(), host) {
            (Ok(IpAddr::V4(range)), Ok(bits), Host::Ipv4(ip)) => in_v4(range, bits, *ip),
            (Ok(IpAddr::V6(range)), Ok(bits), Host::Ipv6(ip)) => in_v6(range, bits, *ip),
            _ => false,
        };
    }
    // a port after the name; an address in brackets or with colons has none to split off
    let (pattern, wanted) = match pattern.rsplit_once(':') {
        Some((rest, port)) if !rest.contains(':') => match port.parse::<u16>() {
            Ok(port) => (rest, Some(port)),
            Err(_) => (pattern, None),
        },
        _ => (pattern, None),
    };
    if wanted.is_some() && wanted != port {
        return false;
    }
    let pattern = pattern.trim_start_matches('[').trim_end_matches(']');
    if let Some(prefix) = pattern.strip_suffix('*') {
        if !prefix.is_empty() && !prefix.starts_with('.') {
            return name.starts_with(prefix);
        }
    }
    let suffix = pattern.trim_start_matches("*.").trim_start_matches('.');
    if suffix.is_empty() {
        return false;
    }
    match host {
        Host::Domain(_) => {
            name == suffix
                || name
                    .strip_suffix(suffix)
                    .is_some_and(|rest| rest.ends_with('.'))
        }
        _ => name == suffix,
    }
}

fn in_v4(range: Ipv4Addr, bits: u32, ip: Ipv4Addr) -> bool {
    bits <= 32
        && (u32::from(range) ^ u32::from(ip))
            .checked_shr(32 - bits)
            .unwrap_or(0)
            == 0
}

fn in_v6(range: Ipv6Addr, bits: u32, ip: Ipv6Addr) -> bool {
    bits <= 128
        && (u128::from(range) ^ u128::from(ip))
            .checked_shr(128 - bits)
            .unwrap_or(0)
            == 0
}

fn list(value: Option<String>) -> Vec<String> {
    value
        .unwrap_or_default()
        .split([',', ';', ' '])
        .map(str::to_owned)
        .collect()
}

fn first_set(
    variables: &dyn Variables,
    names: [&'static str; 2],
) -> Option<(&'static str, String)> {
    names.into_iter().find_map(|name| {
        variables
            .get(name)
            .filter(|value| !value.trim().is_empty())
            .map(|value| (name, value))
    })
}

/// The proxy for `destination`: the app's setting first, then the environment, then the computer's.
/// An address on this computer never uses one.
pub fn choose(
    destination: &Url,
    app: Option<&Url>,
    variables: &dyn Variables,
    computer: &Computer,
) -> Result<Route> {
    if address::is_this_computer(destination) {
        return Ok(Route::direct());
    }
    let no_proxy = list(first_set(variables, ["NO_PROXY", "no_proxy"]).map(|(_, value)| value));
    if excluded(destination, &no_proxy) {
        return Ok(Route {
            note: Some("This address is excluded by NO_PROXY.".to_owned()),
            ..Route::direct()
        });
    }
    if let Some(proxy) = app {
        return Ok(Route {
            proxy: Some(proxy.clone()),
            source: Source::App,
            note: None,
            login: None,
        });
    }
    // encrypted connections use HTTPS_PROXY; many company computers set only HTTP_PROXY
    let found = first_set(variables, ["HTTPS_PROXY", "https_proxy"])
        .or_else(|| first_set(variables, ["HTTP_PROXY", "http_proxy"]));
    if let Some((name, value)) = found {
        let (proxy, login) = read_proxy(&value).ok_or_else(|| {
            Error::because(
                Code::BadAddress,
                "The proxy in an environment variable cannot be used.",
            )
        })?;
        return Ok(Route {
            proxy: Some(proxy),
            source: Source::Environment,
            note: Some(format!("From the environment variable {name}.")),
            login,
        });
    }
    if let Some(fixed) = &computer.fixed {
        if excluded(destination, &computer.exclusions) {
            return Ok(Route {
                note: Some("This address is on the computer's list of exceptions.".to_owned()),
                ..Route::direct()
            });
        }
        let (proxy, _) = read_proxy(fixed).ok_or_else(|| {
            Error::because(Code::BadAddress, "The computer's proxy cannot be used.")
        })?;
        return Ok(Route {
            proxy: Some(proxy),
            source: Source::Computer,
            note: None,
            login: None,
        });
    }
    if computer.script.is_some() {
        return Err(Error::new(Code::ProxyScript));
    }
    Ok(Route {
        note: computer.detection.then(|| {
            "Automatic proxy detection is on on this computer and was not used.".to_owned()
        }),
        ..Route::direct()
    })
}
