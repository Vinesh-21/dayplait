//! Checks that the engine builds, loads and runs. The model here is a tiny test file that comes with
//! the engine and does not recognise speech, so nothing is said about accuracy.

use std::path::{Path, PathBuf};

use dayplait_voice::{Device, Engine, EngineError};

fn data(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/data")
        .join(name)
}

/// The samples of a 16-bit, 16 kHz, mono WAV file.
fn samples(path: &Path) -> Vec<f32> {
    let bytes = std::fs::read(path).unwrap();
    assert_eq!(&bytes[0..4], b"RIFF");
    assert_eq!(&bytes[8..12], b"WAVE");
    let number = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()) as usize;
    let mut at = 12;
    while at + 8 <= bytes.len() {
        let size = number(at + 4);
        let body = &bytes[at + 8..(at + 8 + size).min(bytes.len())];
        match &bytes[at..at + 4] {
            b"fmt " => {
                assert_eq!(&body[0..2], &[1, 0], "not plain samples");
                assert_eq!(&body[2..4], &[1, 0], "not mono");
                assert_eq!(number(at + 12), 16_000, "not 16 kHz");
                assert_eq!(&body[14..16], &[16, 0], "not 16-bit");
            }
            b"data" => {
                return body
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|pair| f32::from(i16::from_le_bytes(*pair)) / 32768.0)
                    .collect();
            }
            _ => {}
        }
        at += 8 + size + size % 2;
    }
    panic!("no audio in {}", path.display());
}

fn runs_on(device: Device) {
    let audio = samples(&data("jfk.wav"));
    assert_eq!(audio.len(), 176_000, "11 seconds of audio");
    let mut engine = Engine::load(&data("for-tests-ggml-tiny.en.bin"), device).unwrap();
    let first = engine.transcribe(&audio).unwrap();
    let second = engine.transcribe(&audio).unwrap();
    assert_eq!(first, second, "the same audio gives the same text");
}

#[test]
fn transcribes_on_the_processor() {
    runs_on(Device::Cpu);
}

#[test]
fn transcribes_on_the_best_device() {
    runs_on(Device::Best);
}

#[test]
fn silence_and_very_short_audio_are_accepted() {
    let mut engine = Engine::load(&data("for-tests-ggml-tiny.en.bin"), Device::Cpu).unwrap();
    assert_eq!(engine.transcribe(&[]).unwrap(), "");
    engine.transcribe(&[0.0; 160]).unwrap();
}

#[test]
fn a_missing_model_is_an_error() {
    let result = Engine::load(&data("no-such-model.bin"), Device::Cpu);
    assert!(matches!(result, Err(EngineError::ModelNotLoaded)));
}

#[test]
fn a_file_that_is_not_a_model_is_an_error() {
    let result = Engine::load(&data("jfk.wav"), Device::Cpu);
    assert!(matches!(result, Err(EngineError::ModelNotLoaded)));
}

#[test]
fn a_model_in_a_folder_with_spaces_and_accents_loads() {
    let folder = std::env::temp_dir().join(format!("dayplait voix é {}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let model = folder.join("modèle test.bin");
    std::fs::copy(data("for-tests-ggml-tiny.en.bin"), &model).unwrap();
    let loaded = Engine::load(&model, Device::Cpu).map(|_| ());
    std::fs::remove_dir_all(&folder).unwrap();
    loaded.unwrap();
}
