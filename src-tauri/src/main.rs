// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  // `Dayplait --io` runs without a window: it serves the agent host over standard input and output
  // (specs/005-agent-access, contracts/io-protocol.md) and never starts the app.
  let args: Vec<String> = std::env::args().skip(1).collect();
  if args.first().map(String::as_str) == Some("--io") {
    std::process::exit(dayplait_lib::io::serve(&args[1..]));
  }
  dayplait_lib::run();
}
