//! A key kept in an environment variable the user names. Only the name is ever stored, and the value
//! is read each time it is needed (FR-046).

use std::fmt;

const MAX_NAME: usize = 200;

/// A variable's name: `[A-Za-z_][A-Za-z0-9_]*`.
#[derive(Clone, PartialEq, Eq)]
pub struct VarName(String);

impl VarName {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for VarName {
    type Error = &'static str;

    fn try_from(name: String) -> Result<Self, Self::Error> {
        let mut bytes = name.bytes();
        let starts = bytes
            .next()
            .is_some_and(|b| b.is_ascii_alphabetic() || b == b'_');
        if starts && name.len() <= MAX_NAME && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            Ok(Self(name))
        } else {
            Err("not a variable name")
        }
    }
}

impl fmt::Debug for VarName {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

/// Where variables are read from; tests supply their own.
pub trait Variables: Send + Sync {
    /// The value, if the variable is set to readable text.
    fn get(&self, name: &str) -> Option<String>;
}

/// The variables Dayplait was started with.
pub struct Process;

impl Variables for Process {
    fn get(&self, name: &str) -> Option<String> {
        std::env::var(name).ok()
    }
}
