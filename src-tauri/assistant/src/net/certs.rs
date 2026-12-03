//! Company certificates the user adds, for networks that inspect secure connections (FR-053;
//! research.md R16). Checking is never turned off: an added certificate only joins those the
//! computer trusts, and one that cannot be read or has expired is refused.
//!
//! Files are kept in a folder of their own under names made here from the certificate's
//! fingerprint, so that no stored name can lead anywhere else.

use std::io::Write;
use std::path::{Path, PathBuf};

use ring::digest;
use x509_parser::pem::Pem;
use x509_parser::prelude::{ASN1Time, FromDer, X509Certificate};

use super::b64;
use crate::config::{self, Id};
use crate::errors::{Code, Error, Result};

/// A certificate file is a few kilobytes; a bundle of the whole web's roots is not wanted.
pub const MAX_FILE: u64 = 1024 * 1024;
const MAX_SUBJECT: usize = 300;

/// A certificate that has been read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Parsed {
    pub der: Vec<u8>,
    pub subject: String,
    /// SHA-256 of `der`, as 64 lower-case hexadecimal characters.
    pub fingerprint: String,
}

fn refused(reason: &'static str) -> Error {
    Error::because(Code::BadCertificate, reason)
}

pub fn fingerprint(der: &[u8]) -> String {
    digest::digest(&digest::SHA256, der)
        .as_ref()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn one(der: &[u8], check_dates: bool) -> Result<Parsed> {
    let (rest, certificate) = X509Certificate::from_der(der)
        .map_err(|_| refused("It does not hold a certificate that can be read."))?;
    if !rest.is_empty() {
        return Err(refused("It holds more than a certificate."));
    }
    let validity = certificate.validity();
    if check_dates && !validity.is_valid() {
        return Err(refused(if validity.not_before > ASN1Time::now() {
            "A certificate in it is not valid yet."
        } else {
            "A certificate in it has expired."
        }));
    }
    let subject: String = certificate
        .subject()
        .to_string()
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_SUBJECT)
        .collect();
    Ok(Parsed {
        der: der.to_vec(),
        subject: if subject.is_empty() {
            "(no name)".to_owned()
        } else {
            subject
        },
        fingerprint: fingerprint(der),
    })
}

fn read_all(bytes: &[u8], check_dates: bool) -> Result<Vec<Parsed>> {
    if bytes.is_empty() {
        return Err(refused("The file is empty."));
    }
    if bytes.len() as u64 > MAX_FILE {
        return Err(refused("The file is far too large."));
    }
    let text = bytes.windows(11).any(|window| window == b"-----BEGIN ");
    if !text {
        return Ok(vec![one(bytes, check_dates)?]);
    }
    let mut found = Vec::new();
    for pem in Pem::iter_from_buffer(bytes) {
        let pem = pem.map_err(|_| refused("The text form of the file is damaged."))?;
        if pem.label == "CERTIFICATE" {
            found.push(one(&pem.contents, check_dates)?);
        }
    }
    if found.is_empty() {
        return Err(refused("It holds no certificate."));
    }
    Ok(found)
}

/// The certificates in a file given by the user, in text (PEM) or binary (DER) form. One that
/// cannot be read, or has expired, refuses the whole file.
pub fn read(bytes: &[u8]) -> Result<Vec<Parsed>> {
    read_all(bytes, true)
}

/// A certificate as text, which is how it is kept.
pub fn to_pem(der: &[u8]) -> String {
    let coded = b64::encode(der);
    let mut text = String::from("-----BEGIN CERTIFICATE-----\n");
    for line in coded.as_bytes().chunks(64) {
        text.push_str(std::str::from_utf8(line).unwrap_or_default());
        text.push('\n');
    }
    text.push_str("-----END CERTIFICATE-----\n");
    text
}

/// The folder the certificates are kept in.
pub struct Folder(PathBuf);

impl Folder {
    pub fn new(path: PathBuf) -> Self {
        Self(path)
    }

    fn file(&self, fingerprint: &str) -> Result<PathBuf> {
        let plain = fingerprint.len() == 64
            && fingerprint
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
        if plain {
            Ok(self.0.join(format!("{fingerprint}.pem")))
        } else {
            Err(Error::new(Code::Invalid))
        }
    }

    /// Keeps the certificates. Returns the fingerprints of those that were not kept before, so that
    /// a failure further on can take them away again.
    pub fn keep(&self, certificates: &[Parsed]) -> Result<Vec<String>> {
        let unwritable = || Error::new(Code::SettingsUnwritable);
        std::fs::create_dir_all(&self.0).map_err(|_| unwritable())?;
        let mut added = Vec::new();
        for certificate in certificates {
            let target = self.file(&certificate.fingerprint)?;
            if target.exists() {
                continue;
            }
            let temporary = self.0.join(format!(".new-{}.tmp", Id::random().as_str()));
            let written = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temporary)
                .and_then(|mut file| {
                    file.write_all(to_pem(&certificate.der).as_bytes())?;
                    file.sync_all()
                })
                .and_then(|()| std::fs::rename(&temporary, &target));
            if written.is_err() {
                let _ = std::fs::remove_file(&temporary);
                self.discard(&added);
                return Err(unwritable());
            }
            added.push(certificate.fingerprint.clone());
        }
        Ok(added)
    }

    /// Deletes what was kept for these fingerprints, as far as it can.
    pub fn discard(&self, fingerprints: &[String]) {
        for fingerprint in fingerprints {
            if let Ok(file) = self.file(fingerprint) {
                let _ = std::fs::remove_file(file);
            }
        }
    }

    /// The certificates that were added, as the connection needs them. A file that has gone, or no
    /// longer holds what it did, is reported rather than skipped: it would have been trusted.
    pub fn load(&self, added: &[config::Certificate]) -> Result<Vec<Vec<u8>>> {
        let mut found = Vec::new();
        for certificate in added {
            let file = self.file(&certificate.fingerprint)?;
            let bytes = std::fs::read(&file).map_err(|_| {
                refused(
                    "A company certificate that was added is missing. Remove it and add it again.",
                )
            })?;
            let read = read_all(&bytes, false)?;
            if read.len() != 1 || read[0].fingerprint != certificate.fingerprint {
                return Err(refused(
                    "A company certificate that was added has changed. Remove it and add it again.",
                ));
            }
            found.push(read[0].der.clone());
        }
        Ok(found)
    }

    pub fn folder(&self) -> &Path {
        &self.0
    }
}
