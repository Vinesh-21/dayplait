//! The speech engine (whisper.cpp), reached through the few functions in `engine/shim.cpp`.

use std::ffi::{CStr, CString};
use std::fmt;
use std::os::raw::{c_char, c_int};
use std::path::Path;
use std::ptr::NonNull;

/// An engine inside the C++ code; never looked into from Rust.
#[repr(C)]
struct Raw {
    _private: [u8; 0],
}

// must match engine/shim.cpp
extern "C" {
    fn dp_engine_load(model_path: *const c_char, use_gpu: bool) -> *mut Raw;
    fn dp_engine_transcribe(
        engine: *mut Raw,
        samples: *const f32,
        count: c_int,
        threads: c_int,
    ) -> c_int;
    fn dp_engine_segment_count(engine: *mut Raw) -> c_int;
    fn dp_engine_segment_text(engine: *mut Raw, index: c_int) -> *const c_char;
    fn dp_engine_free(engine: *mut Raw);
}

/// Where to do the work.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Device {
    /// The graphics processor where the build includes it (Apple Silicon), otherwise the processor.
    Best,
    /// The processor only.
    Cpu,
}

#[derive(Debug, PartialEq, Eq)]
pub enum EngineError {
    /// The processor lacks instructions the engine was built with.
    UnsupportedComputer,
    /// The model file is missing, unreadable or not a model.
    ModelNotLoaded,
    AudioTooLong,
    TranscriptionFailed,
}

impl fmt::Display for EngineError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::UnsupportedComputer => "this computer's processor is too old for speech",
            Self::ModelNotLoaded => "the speech model could not be loaded",
            Self::AudioTooLong => "the recording is too long",
            Self::TranscriptionFailed => "the recording could not be turned into text",
        })
    }
}

impl std::error::Error for EngineError {}

/// Whether the engine's instructions are available. Checked before any engine code runs, because
/// running them on a processor without them would end the program.
pub fn computer_is_supported() -> bool {
    #[cfg(target_arch = "x86_64")]
    {
        std::arch::is_x86_feature_detected!("sse4.2")
            && std::arch::is_x86_feature_detected!("avx")
            && std::arch::is_x86_feature_detected!("avx2")
            && std::arch::is_x86_feature_detected!("bmi2")
            && std::arch::is_x86_feature_detected!("fma")
            && std::arch::is_x86_feature_detected!("f16c")
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        true
    }
}

/// How many threads to give the engine on a computer with this many logical processors: half of
/// them, from 1 to 4. The engine's threads wait for each other by spinning, so when they have to
/// share processors a transcription can take hundreds of times longer.
fn thread_count(logical: usize) -> c_int {
    (logical / 2).clamp(1, 4) as c_int
}

/// A loaded speech model. Freed when dropped.
pub struct Engine {
    raw: NonNull<Raw>,
}

// SAFETY: an engine is not tied to the thread that loaded it, and every use needs `&mut self`, so it
// is never used from two threads at once. It is deliberately not `Sync`.
unsafe impl Send for Engine {}

impl Engine {
    pub fn load(model: &Path, device: Device) -> Result<Self, EngineError> {
        if !computer_is_supported() {
            return Err(EngineError::UnsupportedComputer);
        }
        if !model.is_file() {
            return Err(EngineError::ModelNotLoaded);
        }
        // the engine expects UTF-8 on every system
        let path = model
            .to_str()
            .and_then(|path| CString::new(path).ok())
            .ok_or(EngineError::ModelNotLoaded)?;
        // SAFETY: `path` is a terminated string that outlives the call.
        let raw = unsafe { dp_engine_load(path.as_ptr(), device == Device::Best) };
        NonNull::new(raw)
            .map(|raw| Self { raw })
            .ok_or(EngineError::ModelNotLoaded)
    }

    /// The English text spoken in `samples`, which are 16 kHz mono between -1 and 1.
    pub fn transcribe(&mut self, samples: &[f32]) -> Result<String, EngineError> {
        if samples.is_empty() {
            return Ok(String::new());
        }
        let count = c_int::try_from(samples.len()).map_err(|_| EngineError::AudioTooLong)?;
        let threads = thread_count(std::thread::available_parallelism().map_or(1, |n| n.get()));
        // SAFETY: the engine is live and used by nothing else, and `samples` holds `count` values.
        let status =
            unsafe { dp_engine_transcribe(self.raw.as_ptr(), samples.as_ptr(), count, threads) };
        if status != 0 {
            return Err(EngineError::TranscriptionFailed);
        }
        let mut text = Vec::new();
        // SAFETY: the engine is live; indexes are below the count it reports; each text is a
        // terminated string valid until the next transcription, and is copied at once.
        unsafe {
            for index in 0..dp_engine_segment_count(self.raw.as_ptr()) {
                let segment = dp_engine_segment_text(self.raw.as_ptr(), index);
                if !segment.is_null() {
                    text.extend_from_slice(CStr::from_ptr(segment).to_bytes());
                }
            }
        }
        // joined first, because one character can be split between two segments
        Ok(String::from_utf8_lossy(&text).trim().to_owned())
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        // SAFETY: the pointer came from `dp_engine_load` and is freed only here.
        unsafe { dp_engine_free(self.raw.as_ptr()) }
    }
}

#[cfg(test)]
mod tests {
    use super::thread_count;

    #[test]
    fn threads_leave_processors_free() {
        let expected = [(1, 1), (2, 1), (4, 2), (6, 3), (8, 4), (10, 4), (32, 4)];
        for (logical, threads) in expected {
            assert_eq!(
                thread_count(logical),
                threads,
                "{logical} logical processors"
            );
        }
    }
}
