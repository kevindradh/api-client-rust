fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "send_request",
            "list_requests",
            "get_request",
            "save_request",
            "delete_request",
        ]),
    ))
    .expect("failed to build Tauri configuration");
}
