fn main() {
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=macos/speech_bridge.m");
        println!("cargo:rerun-if-changed=macos/speech_bridge.h");
        println!("cargo:rustc-link-lib=framework=Speech");
        println!("cargo:rustc-link-lib=framework=AVFoundation");
        println!("cargo:rustc-link-lib=framework=Foundation");
        cc::Build::new()
            .file("macos/speech_bridge.m")
            .flag("-fobjc-arc")
            .flag("-Wno-unused-parameter")
            .include("macos")
            .compile("mathed_speech_bridge");
    }
    tauri_build::build();
}
