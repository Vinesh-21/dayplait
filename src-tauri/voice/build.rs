//! Compiles the kept speech engine (see `engine/CMakeLists.txt`). Needs CMake and a C++ compiler.

use std::env;

fn main() {
    println!("cargo:rerun-if-changed=engine");
    println!("cargo:rerun-if-changed=vendor");
    println!("cargo:rerun-if-env-changed=MACOSX_DEPLOYMENT_TARGET");

    let var = |name: &str| env::var(name).unwrap_or_else(|_| panic!("{name} is not set"));
    let system = var("CARGO_CFG_TARGET_OS");
    let arch = var("CARGO_CFG_TARGET_ARCH");

    let mut build = cmake::Config::new("engine");
    build
        // always optimised: the engine is unusably slow otherwise, and Windows cannot link a debug
        // C++ runtime into a Rust program
        .profile("Release")
        .define("DAYPLAIT_ARCH", &arch)
        .build_target("dayplait_engine");
    if system == "windows" && var("CARGO_CFG_TARGET_ENV") == "msvc" {
        // The cmake crate replaces CMake's release flags for this compiler with ones that have no
        // optimisation, which makes the engine many times slower. Set them in full.
        let features = env::var("CARGO_CFG_TARGET_FEATURE").unwrap_or_default();
        let runtime = if features.split(',').any(|feature| feature == "crt-static") {
            "/MT"
        } else {
            "/MD"
        };
        let flags = format!("{runtime} /O2 /Ob2 /DNDEBUG");
        build
            .define("CMAKE_C_FLAGS_RELEASE", &flags)
            .define("CMAKE_CXX_FLAGS_RELEASE", &flags);
    }
    if system == "macos" {
        // the oldest macOS the result must run on, as set by the app's build
        if let Ok(oldest) = env::var("MACOSX_DEPLOYMENT_TARGET") {
            build.define("CMAKE_OSX_DEPLOYMENT_TARGET", oldest);
        }
    }
    let output = build.build();

    println!(
        "cargo:rustc-link-search=native={}",
        output.join("build").join("out").display()
    );
    // each library before the ones it uses
    let mut libraries = vec!["dayplait_engine", "ggml"];
    let metal = system == "macos" && arch == "aarch64";
    if metal {
        libraries.push("ggml-metal");
    }
    if system == "macos" {
        libraries.push("ggml-blas");
    }
    libraries.extend(["ggml-cpu", "ggml-base"]);
    for library in libraries {
        println!("cargo:rustc-link-lib=static={library}");
    }

    match system.as_str() {
        "macos" => {
            println!("cargo:rustc-link-lib=framework=Foundation");
            println!("cargo:rustc-link-lib=framework=Accelerate");
            if metal {
                println!("cargo:rustc-link-lib=framework=Metal");
                println!("cargo:rustc-link-lib=framework=MetalKit");
            }
            println!("cargo:rustc-link-lib=dylib=c++");
        }
        "windows" => println!("cargo:rustc-link-lib=dylib=advapi32"),
        // not a released system; enough to build there
        _ => println!("cargo:rustc-link-lib=dylib=stdc++"),
    }
}
