//! Company certificates: adding, listing, removing, and what a network that inspects secure
//! connections needs (FR-053, SC-014).

mod support;

use std::path::Path;

use dayplait_assistant::config;
use dayplait_assistant::errors::Code;
use dayplait_assistant::net::certs;
use support::certs::Authority;
use support::lab::{listing, Lab};
use support::mock::Reply;
use support::proxy::Mode;

fn code<T>(result: dayplait_assistant::errors::Result<T>) -> Code {
    result.map(|_| ()).unwrap_err().code
}

fn kept(lab: &Lab) -> Vec<String> {
    let folder = lab.folder.path().join("certificates");
    let mut names: Vec<String> = std::fs::read_dir(folder)
        .map(|entries| {
            entries
                .flatten()
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

fn der_of(pem: &str) -> Vec<u8> {
    let body: String = pem.lines().filter(|l| !l.starts_with("-----")).collect();
    // the standard's own table, so that the test does not lean on what it tests
    let value =
        |c: char| "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".find(c);
    let mut out = Vec::new();
    let (mut bits, mut have) = (0u32, 0);
    for c in body.chars().filter(|c| *c != '=') {
        bits = bits << 6 | value(c).unwrap() as u32;
        have += 6;
        if have >= 8 {
            have -= 8;
            out.push((bits >> have) as u8);
            bits &= (1 << have) - 1;
        }
    }
    out
}

#[test]
fn a_certificate_in_text_form_is_added_listed_and_kept_by_its_fingerprint() {
    let lab = Lab::new();
    let company = Authority::new("Company Root");
    let file = lab.file("company.pem", company.pem());
    let listed = lab.assistant.add_certificate(&file).unwrap();
    assert_eq!(listed.len(), 1);
    assert!(
        listed[0].subject.contains("Company Root"),
        "{}",
        listed[0].subject
    );
    let fingerprint = certs::fingerprint(company.der());
    assert_eq!(listed[0].fingerprint, fingerprint);
    assert_eq!(fingerprint.len(), 64);
    assert_eq!(kept(&lab), [format!("{fingerprint}.pem")]);

    // it is in the settings, which hold no certificate, only what names one
    let saved = std::fs::read_to_string(lab.folder.path().join("assistant.json")).unwrap();
    assert!(saved.contains(&fingerprint) && !saved.contains("BEGIN CERTIFICATE"));
    assert_eq!(
        lab.assistant.state().network.certificates[0].fingerprint,
        fingerprint
    );
    assert_eq!(
        config::load(&lab.folder.path().join("assistant.json"))
            .unwrap()
            .unwrap()
            .network
            .certificates
            .len(),
        1
    );

    // the same file again adds nothing
    assert_eq!(lab.assistant.add_certificate(&file).unwrap().len(), 1);
    assert_eq!(kept(&lab).len(), 1);

    let listed = lab.assistant.remove_certificate(&fingerprint).unwrap();
    assert!(listed.is_empty());
    assert!(kept(&lab).is_empty());
}

#[test]
fn the_binary_form_and_a_file_of_several_are_read() {
    let lab = Lab::new();
    let (one, two) = (Authority::new("One"), Authority::new("Two"));
    let binary = lab.folder.path().join("one.der");
    std::fs::write(&binary, one.der()).unwrap();
    let listed = lab.assistant.add_certificate(&binary).unwrap();
    assert!(listed[0].subject.contains("One"));
    // kept as text, whatever it came as
    let text = std::fs::read_to_string(
        lab.folder
            .path()
            .join("certificates")
            .join(format!("{}.pem", listed[0].fingerprint)),
    )
    .unwrap();
    assert_eq!(der_of(&text), one.der());

    let bundle = lab.file(
        "both.pem",
        &format!("{}\n# a note\n{}", one.pem(), two.pem()),
    );
    let listed = lab.assistant.add_certificate(&bundle).unwrap();
    assert_eq!(listed.len(), 2);
    assert_eq!(kept(&lab).len(), 2);
}

#[test]
fn a_file_that_is_not_a_good_certificate_is_refused_with_a_reason_and_nothing_is_kept() {
    let lab = Lab::new();
    let good = Authority::new("Good");
    let expired = Authority::expired("Old");
    let early = Authority::not_yet("Early");
    let big = vec![b'x'; 1024 * 1024 + 10];
    for (name, bytes, reason) in [
        ("empty", Vec::new(), "empty"),
        (
            "garbage",
            b"this is not a certificate".to_vec(),
            "certificate",
        ),
        (
            "truncated",
            good.pem().as_bytes()[..200].to_vec(),
            "certificate",
        ),
        ("expired", expired.pem().as_bytes().to_vec(), "expired"),
        ("early", early.pem().as_bytes().to_vec(), "not valid yet"),
        ("big", big, "too large"),
        (
            "one bad",
            format!("{}{}", good.pem(), expired.pem()).into_bytes(),
            "expired",
        ),
        ("der expired", expired.der().to_vec(), "expired"),
        (
            "key only",
            b"-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n".to_vec(),
            "no certificate",
        ),
    ] {
        let file = lab.folder.path().join(name);
        std::fs::write(&file, bytes).unwrap();
        let error = lab.assistant.add_certificate(&file).unwrap_err();
        assert_eq!(error.code, Code::BadCertificate, "{name}");
        assert!(error.message.contains(reason), "{name}: {}", error.message);
        assert!(!error.message.contains("BEGIN"), "{name}");
    }
    assert!(kept(&lab).is_empty());
    assert!(lab.assistant.state().network.certificates.is_empty());
    let missing = lab
        .assistant
        .add_certificate(Path::new("/no/such/file.pem"));
    assert_eq!(code(missing), Code::BadCertificate);
}

#[test]
fn at_most_ten_are_kept() {
    let lab = Lab::new();
    for n in 0..10 {
        let file = lab.file(
            &format!("{n}.pem"),
            Authority::new(&format!("Root {n}")).pem(),
        );
        lab.assistant.add_certificate(&file).unwrap();
    }
    let one_more = lab.file("more.pem", Authority::new("One more").pem());
    assert_eq!(
        code(lab.assistant.add_certificate(&one_more)),
        Code::BadCertificate
    );
    assert_eq!(kept(&lab).len(), 10);
    assert_eq!(lab.assistant.state().network.certificates.len(), 10);
}

#[test]
fn a_hostile_name_never_reads_or_removes_anything_outside_the_folder() {
    let lab = Lab::new();
    let outside = lab.folder.path().join("outside.pem");
    std::fs::write(&outside, "precious").unwrap();
    let file = lab.file("c.pem", Authority::new("Root").pem());
    lab.assistant.add_certificate(&file).unwrap();

    for hostile in [
        "../outside",
        "../outside.pem",
        "..",
        "/etc/passwd",
        "a/b",
        "..\\outside",
        "",
        &"0".repeat(63),
        &format!("{}/../../outside", "0".repeat(20)),
        &"G".repeat(64),
    ] {
        assert_eq!(
            code(lab.assistant.remove_certificate(hostile)),
            Code::Invalid,
            "{hostile}"
        );
    }
    assert_eq!(std::fs::read_to_string(&outside).unwrap(), "precious");
    assert_eq!(kept(&lab).len(), 1);

    // a settings file edited to name another file is damaged, and is neither read nor replaced
    let path = lab.folder.path().join("assistant.json");
    let mut edited: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
    edited["network"]["certificates"][0]["file"] = "../outside.pem".into();
    let text = edited.to_string();
    std::fs::write(&path, &text).unwrap();
    let state = lab.assistant.state();
    assert_eq!(state.problem.unwrap().code, Code::SettingsDamaged);
    assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
    assert_eq!(std::fs::read_to_string(&outside).unwrap(), "precious");

    edited["network"]["certificates"][0]["file"] = serde_json::Value::Null;
    edited["network"]["certificates"][0]["fingerprint"] = "../outside".into();
    std::fs::write(&path, edited.to_string()).unwrap();
    assert_eq!(
        lab.assistant.state().problem.unwrap().code,
        Code::SettingsDamaged
    );
    assert_eq!(std::fs::read_to_string(&outside).unwrap(), "precious");
}

#[test]
fn the_folder_itself_refuses_a_name_that_is_not_a_fingerprint() {
    // even if something above it let a hostile name through
    let lab = Lab::new();
    let outside = lab.folder.path().join("outside.pem");
    std::fs::write(&outside, Authority::new("Outside").pem()).unwrap();
    let folder = certs::Folder::new(lab.folder.path().join("certificates"));
    std::fs::create_dir_all(lab.folder.path().join("certificates")).unwrap();
    let entry = |fingerprint: &str| config::Certificate {
        file: "x.pem".into(),
        subject: "x".into(),
        fingerprint: fingerprint.into(),
    };
    for hostile in [
        "../outside",
        "../outside.pem",
        "..",
        "",
        "/etc/passwd",
        &"A".repeat(64),
    ] {
        let loaded = folder.load(&[entry(hostile)]);
        assert_eq!(
            loaded.map(|_| ()).unwrap_err().code,
            Code::Invalid,
            "{hostile}"
        );
        folder.discard(&[hostile.to_owned()]);
    }
    assert!(outside.exists());
    // and the same through "keep": it is named by what it holds
    let one = certs::read(Authority::new("Kept").pem().as_bytes()).unwrap();
    let mut forged = one.clone();
    forged[0].fingerprint = "../outside".into();
    assert_eq!(
        folder.keep(&forged).map(|_| ()).unwrap_err().code,
        Code::Invalid
    );
    assert!(outside.exists());
}

#[test]
fn nothing_in_the_program_can_turn_checking_off() {
    fn walk(folder: &Path, found: &mut Vec<std::path::PathBuf>) {
        for entry in std::fs::read_dir(folder).unwrap().flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            if path.is_dir() {
                // what is built, kept and tested is not what ships
                if ![
                    "target",
                    "tests",
                    "examples",
                    "vendor",
                    "node_modules",
                    "gen",
                ]
                .contains(&name.as_str())
                {
                    walk(&path, found);
                }
            } else if name.ends_with(".rs") || name == "Cargo.toml" {
                found.push(path);
            }
        }
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let mut files = Vec::new();
    walk(root, &mut files);
    assert!(files.len() > 20, "the code was not found");
    let forbidden = [
        "accept_invalid",
        "danger_accept",
        "dangerous()",
        "dangerous_configuration",
        "NoCertificateVerification",
        "ServerCertVerifier",
        "with_custom_certificate_verifier",
        "set_certificate_verifier",
        "native-tls",
        "tls_certs_only",
    ];
    for file in files {
        let text = std::fs::read_to_string(&file).unwrap();
        for word in forbidden {
            assert!(!text.contains(word), "{word} in {file:?}");
        }
    }
}

#[tokio::test]
async fn a_request_through_an_inspecting_proxy_fails_before_and_works_after_its_certificate_is_added(
) {
    let lab = Lab::new();
    let backend = lab.backend(vec![]);
    let proxy = lab.proxy(
        Mode::Inspect(lab.company.clone(), vec![listing(), listing()]),
        &backend,
    );
    let id = lab.model();
    lab.use_proxy(&proxy);

    let before = lab.test(&id).await;
    assert!(!before.ok);
    assert_eq!(before.error.as_ref().unwrap().code, Code::Certificate);
    assert!(before.error.unwrap().next.contains("certificate"));
    // the proxy was used and is named, without its login
    assert_eq!(before.proxy.source, "app");
    assert_eq!(before.proxy.server.as_deref(), Some(proxy.url().as_str()));
    assert!(
        proxy.inspected.lock().unwrap().is_empty(),
        "nothing was sent before the certificate was trusted"
    );

    // the provider's own authority is not the one that is needed
    lab.trust(&lab.provider);
    assert_eq!(lab.test(&id).await.error.unwrap().code, Code::Certificate);

    lab.trust(&lab.company);
    let after = lab.test(&id).await;
    assert!(after.ok, "{:?}", after.error);
    assert_eq!(proxy.inspected.lock().unwrap().len(), 1);
    assert_eq!(proxy.asked()[0].target, "provider.test:443");

    // taking the certificate away takes the trust away
    let fingerprint = certs::fingerprint(lab.company.der());
    lab.assistant.remove_certificate(&fingerprint).unwrap();
    assert_eq!(lab.test(&id).await.error.unwrap().code, Code::Certificate);
}

#[tokio::test]
async fn a_certificate_that_went_missing_is_said_and_not_skipped() {
    let lab = Lab::new();
    let backend = lab.backend(vec![listing()]);
    let proxy = lab.proxy(Mode::Open, &backend);
    let id = lab.model();
    lab.use_proxy(&proxy);
    lab.trust(&lab.provider);
    assert!(lab.test(&id).await.ok);
    for entry in std::fs::read_dir(lab.folder.path().join("certificates"))
        .unwrap()
        .flatten()
    {
        std::fs::remove_file(entry.path()).unwrap();
    }
    let result = lab.test(&id).await;
    let error = result.error.unwrap();
    assert_eq!(error.code, Code::BadCertificate);
    assert!(error.message.contains("missing"), "{}", error.message);
}

#[tokio::test]
async fn a_direct_connection_needs_no_added_certificate_when_the_computer_trusts_it() {
    // an address on this computer is reached directly, and added certificates are not used for it
    let lab = Lab::new();
    let server = support::mock::Server::start(vec![Reply::ok("{}")]);
    let entry = serde_json::from_value(serde_json::json!({
        "name": "Local", "provider": "compatible", "model": "m",
        "address": server.url("/v1"), "credential": { "value": "k" },
    }))
    .unwrap();
    let id = lab.assistant.add_model(entry).unwrap().id;
    lab.assistant.give_consent(&id).unwrap();
    lab.trust(&lab.company);
    let result = lab.test(&id).await;
    assert!(result.proxy.server.is_none());
}
