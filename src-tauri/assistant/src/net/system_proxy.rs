//! What the computer says about proxies: the one it names, its list of exceptions, a configuration
//! script and automatic detection (research.md R15). Only the first two are used; a script is
//! never run and detection is never done (FR-055).

use super::proxy::Computer;

/// The settings of the user running Dayplait. Anything that cannot be read counts as not set.
pub fn read() -> Computer {
    read_here()
}

#[cfg(target_os = "macos")]
fn read_here() -> Computer {
    use system_configuration::core_foundation::array::CFArray;
    use system_configuration::core_foundation::base::{CFType, CFTypeRef, TCFType};
    use system_configuration::core_foundation::number::CFNumber;
    use system_configuration::core_foundation::string::CFString;
    use system_configuration::dynamic_store::SCDynamicStoreBuilder;

    let Some(settings) = SCDynamicStoreBuilder::new("Dayplait")
        .build()
        .and_then(|store| store.get_proxies())
    else {
        return Computer::default();
    };
    let value = |key: &str| {
        settings
            .find(CFString::new(key))
            .map(|found| (*found).clone())
    };
    let flag = |key: &str| {
        value(key)
            .and_then(|found| found.downcast::<CFNumber>())
            .and_then(|number| number.to_i64())
            == Some(1)
    };
    let text = |key: &str| {
        value(key)
            .and_then(|found| found.downcast::<CFString>())
            .map(|text| text.to_string())
            .filter(|text| !text.is_empty())
    };
    let number = |key: &str| {
        value(key)
            .and_then(|found| found.downcast::<CFNumber>())
            .and_then(|number| number.to_i64())
    };
    // the proxy for encrypted connections, or failing that the plain one
    let fixed = [("HTTPS", "HTTPS"), ("HTTP", "HTTP")]
        .into_iter()
        .find_map(|(enable, name)| {
            if !flag(&format!("{enable}Enable")) {
                return None;
            }
            let host = text(&format!("{name}Proxy"))?;
            Some(match number(&format!("{name}Port")) {
                Some(port) => format!("{host}:{port}"),
                None => host,
            })
        });
    let exclusions = value("ExceptionsList")
        .and_then(|found| found.downcast::<CFArray>())
        .map(|list| {
            list.get_all_values()
                .into_iter()
                // SAFETY: the array's items are Core Foundation objects; the type is checked
                // before one is used as text
                .filter_map(|item| {
                    unsafe { CFType::wrap_under_get_rule(item as CFTypeRef) }.downcast::<CFString>()
                })
                .map(|text| text.to_string())
                .collect()
        })
        .unwrap_or_default();
    Computer {
        fixed,
        exclusions,
        script: flag("ProxyAutoConfigEnable")
            .then(|| text("ProxyAutoConfigURLString"))
            .flatten(),
        detection: flag("ProxyAutoDiscoveryEnable"),
    }
}

#[cfg(windows)]
fn read_here() -> Computer {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::Networking::WinHttp::{
        WinHttpGetIEProxyConfigForCurrentUser, WINHTTP_CURRENT_USER_IE_PROXY_CONFIG,
    };

    /// Reads and frees a text the system allocated.
    unsafe fn take(text: *mut u16) -> Option<String> {
        if text.is_null() {
            return None;
        }
        let mut length = 0;
        while *text.add(length) != 0 {
            length += 1;
        }
        let read = String::from_utf16_lossy(std::slice::from_raw_parts(text, length));
        GlobalFree(text.cast());
        Some(read).filter(|read| !read.is_empty())
    }

    let mut settings = WINHTTP_CURRENT_USER_IE_PROXY_CONFIG {
        fAutoDetect: 0,
        lpszAutoConfigUrl: std::ptr::null_mut(),
        lpszProxy: std::ptr::null_mut(),
        lpszProxyBypass: std::ptr::null_mut(),
    };
    // SAFETY: the system fills the structure and gives the texts to us to free
    unsafe {
        if WinHttpGetIEProxyConfigForCurrentUser(&mut settings) == 0 {
            return Computer::default();
        }
        let script = take(settings.lpszAutoConfigUrl);
        let proxy = take(settings.lpszProxy);
        let bypass = take(settings.lpszProxyBypass);
        Computer {
            fixed: proxy.as_deref().and_then(parse_windows_proxy),
            exclusions: bypass
                .as_deref()
                .map(parse_windows_bypass)
                .unwrap_or_default(),
            script,
            detection: settings.fAutoDetect != 0,
        }
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn read_here() -> Computer {
    Computer::default()
}

/// Windows writes the proxy as `host:port` for everything, or as `http=host:port;https=…;socks=…`.
/// The one for encrypted connections is wanted; failing that the one for everything, then the
/// plain one. A proxy that speaks only `socks` is not used.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn parse_windows_proxy(text: &str) -> Option<String> {
    let mut all = None;
    let (mut secure, mut plain) = (None, None);
    for part in text.split([';', ' ']).filter(|part| !part.is_empty()) {
        match part.split_once('=') {
            Some((scheme, value)) => match scheme.to_ascii_lowercase().as_str() {
                "https" => secure = Some(value),
                "http" => plain = Some(value),
                _ => {}
            },
            None => all = Some(part),
        }
    }
    secure.or(all).or(plain).map(str::to_owned)
}

/// The exceptions: names separated by `;`, `<local>` among them.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn parse_windows_bypass(text: &str) -> Vec<String> {
    text.split([';', ','])
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(str::to_owned)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_proxies_are_read_in_both_forms() {
        for (written, expected) in [
            ("proxy.corp:8080", Some("proxy.corp:8080")),
            ("http=a:1;https=b:2;ftp=c:3", Some("b:2")),
            ("http=a:1;socks=c:3", Some("a:1")),
            ("socks=c:3", None),
            ("", None),
        ] {
            assert_eq!(
                parse_windows_proxy(written).as_deref(),
                expected,
                "{written}"
            );
        }
        assert_eq!(
            parse_windows_bypass("*.corp.example.com;<local>; 10.*"),
            ["*.corp.example.com", "<local>", "10.*"]
        );
    }

    #[test]
    fn this_computer_can_be_asked() {
        // whatever it says, it says without failing
        let _ = read();
    }
}
