//! The rules, key storage and networking of Dayplait's assistant. It does not depend on the desktop
//! shell, so it can be tested on its own. The design is in `specs/002-ai-assistant/`.

pub mod config;
pub mod consent;
pub mod errors;
pub mod models;
pub mod net;
pub mod providers;
pub mod secrets;
pub mod service;
pub mod session;
pub mod setup;
