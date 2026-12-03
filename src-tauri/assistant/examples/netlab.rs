//! A pretend company network for trying the assistant by hand. Not part of the app.
//!
//!     netlab MODE FOLDER
//!
//! It starts a pretend model service that can be reached only as `provider.test`, and a proxy in
//! front of it in the way MODE says, writes the certificates to FOLDER and prints what to enter.
//! It runs until it is stopped (Ctrl+C). Nothing in it is real, and nothing leaves this computer.
//!
//! Modes: open, login, windows, refuse, close, hold, inspect, page.
//!
//! Enter the proxy's address in the assistant's network settings, add a "Compatible service" model
//! with the address printed, any key and any model name, agree, and test it.

#[path = "../tests/support/mod.rs"]
mod support;

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use support::certs::Authority;
use support::lab::{listing, HOST};
use support::mock::{Reply, Server};
use support::proxy::{Mode, Proxy};

const MODES: &str = "open, login, windows, refuse, close, hold, inspect, page";
const USER: &str = "ann";
const PASSWORD: &str = "invented-password";

fn main() {
    let mut arguments = std::env::args().skip(1);
    let (Some(mode), Some(folder)) = (arguments.next(), arguments.next()) else {
        eprintln!("usage: netlab MODE FOLDER\nmodes: {MODES}");
        std::process::exit(2);
    };
    let provider = Authority::new("Provider Test Authority");
    let company = Arc::new(Authority::new("Company Test Authority"));
    let answers = |page: bool| -> Vec<Reply> {
        (0..10_000)
            .map(|_| {
                if page {
                    Reply::ok("<html>Blocked by policy</html>").header("content-type", "text/html")
                } else {
                    listing()
                }
            })
            .collect()
    };
    let (mode, what) = match mode.as_str() {
        "open" => (
            Mode::Open,
            "Opens the tunnel. Add provider.pem for the certificate to be trusted.".to_owned(),
        ),
        "login" => (
            Mode::Login(USER.into(), PASSWORD.into()),
            format!("Wants the login {USER} and {PASSWORD} (basic). Then add provider.pem."),
        ),
        "windows" => (
            Mode::WindowsOnly,
            "Offers only a Windows-style login.".to_owned(),
        ),
        "refuse" => (Mode::Refuse(403), "Refuses every address.".to_owned()),
        "close" => (Mode::Close, "Closes the connection at once.".to_owned()),
        "hold" => (
            Mode::Hold(Duration::from_secs(4)),
            "Holds replies back four seconds. Then add provider.pem.".to_owned(),
        ),
        "inspect" => (
            Mode::Inspect(company.clone(), answers(false)),
            "Inspects secure connections with its own certificate: add company.pem.".to_owned(),
        ),
        "page" => (
            Mode::Inspect(company.clone(), answers(true)),
            "Inspects connections and answers with a web page. Add company.pem.".to_owned(),
        ),
        _ => {
            eprintln!("unknown mode\nmodes: {MODES}");
            std::process::exit(2);
        }
    };
    let backend = Server::start_secure(answers(false), provider.server(HOST));
    let routes = HashMap::from([(format!("{HOST}:443"), backend.socket())]);
    let proxy = Proxy::start(mode, routes);

    let folder = Path::new(&folder);
    std::fs::create_dir_all(folder).expect("the folder");
    for (name, authority) in [("provider.pem", &provider), ("company.pem", &company)] {
        std::fs::write(folder.join(name), authority.pem()).expect("a certificate file");
    }
    println!("{what}\n");
    println!("Proxy to enter:    {}", proxy.url());
    println!("Model address:     https://{HOST}/v1");
    println!("Certificates in:   {}", folder.display());
    println!("\nRunning. Press Ctrl+C to stop.");
    loop {
        std::thread::sleep(Duration::from_secs(3600));
    }
}
