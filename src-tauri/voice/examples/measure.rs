//! Times how long 30 seconds of speech take to become text. Not part of the app.
//!
//!     cargo run --release -p dayplait-voice --example measure -- MODEL WAV [--cpu] [--text]
//!
//! WAV is a 16-bit, 16 kHz, mono file; it is repeated or cut to 30 seconds. `--cpu` keeps the work
//! off the graphics processor; `--text` also prints the recognised text.

use std::path::Path;
use std::process::ExitCode;
use std::time::Instant;

use dayplait_voice::{Device, Engine};

const SECONDS: usize = 30;
const RATE: usize = 16_000;
const RUNS: usize = 3;

fn samples(path: &Path) -> Result<Vec<f32>, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a WAV file".into());
    }
    let mut at = 12;
    let mut format_is_right = false;
    while at + 8 <= bytes.len() {
        let size = u32::from_le_bytes(bytes[at + 4..at + 8].try_into().unwrap()) as usize;
        let body = &bytes[at + 8..bytes.len().min(at.saturating_add(8).saturating_add(size))];
        match &bytes[at..at + 4] {
            b"fmt " if body.len() >= 16 => {
                format_is_right = body[0..4] == [1, 0, 1, 0]
                    && body[4..8] == (RATE as u32).to_le_bytes()
                    && body[14..16] == [16, 0];
            }
            b"data" if format_is_right => {
                return Ok(body
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|pair| f32::from(i16::from_le_bytes(*pair)) / 32768.0)
                    .collect());
            }
            _ => {}
        }
        at = at.saturating_add(8 + size + size % 2);
    }
    Err("not a 16-bit, 16 kHz, mono WAV file".into())
}

fn run() -> Result<(), String> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| arguments.iter().any(|a| a == name);
    let files: Vec<&String> = arguments.iter().filter(|a| !a.starts_with("--")).collect();
    let [model, wav] = files[..] else {
        return Err("usage: measure MODEL WAV [--cpu] [--text]".into());
    };
    let audio: Vec<f32> = samples(Path::new(wav))?;
    if audio.is_empty() {
        return Err("the recording is empty".into());
    }
    let audio: Vec<f32> = audio.into_iter().cycle().take(SECONDS * RATE).collect();
    let device = if flag("--cpu") {
        Device::Cpu
    } else {
        Device::Best
    };

    let started = Instant::now();
    let mut engine = Engine::load(Path::new(model), device).map_err(|e| e.to_string())?;
    println!(
        "model loaded in {:.2} s ({device:?})",
        started.elapsed().as_secs_f64()
    );
    let mut text = String::new();
    for run in 1..=RUNS {
        let started = Instant::now();
        text = engine.transcribe(&audio).map_err(|e| e.to_string())?;
        println!(
            "run {run}: {SECONDS} s of audio in {:.2} s",
            started.elapsed().as_secs_f64()
        );
    }
    if flag("--text") {
        println!("{text}");
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
