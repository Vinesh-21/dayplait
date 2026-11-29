//! Turns speech into text on the user's computer. Nothing here uses the network, and audio is only
//! ever held in memory.

pub mod engine;

pub use engine::{Device, Engine, EngineError};
