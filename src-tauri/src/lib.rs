mod commands;
mod http;
mod models;
mod storage;

use tauri::webview::NewWindowResponse;
use tauri::{Manager, WebviewWindowBuilder};

fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(http::HttpClient::new()?);
            app.manage(storage::Storage::new(&app.path().app_local_data_dir()?));
            let window = &app.config().app.windows[0];
            WebviewWindowBuilder::from_config(app, window)?
                .on_navigation(|url| {
                    // Tauri's bundled origin differs on Windows and Unix.
                    let local = matches!(
                        (url.scheme(), url.host_str(), url.port()),
                        ("tauri", Some("localhost"), None)
                            | ("http", Some("tauri.localhost"), None)
                    );
                    let dev = cfg!(debug_assertions)
                        && matches!(
                            (url.scheme(), url.host_str(), url.port()),
                            ("http", Some("127.0.0.1"), Some(1420))
                        );
                    local || dev
                })
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::send_request,
            commands::list_requests,
            commands::get_request,
            commands::save_request,
            commands::delete_request
        ])
        .run(app_context())
        .expect("failed to run API Client");
}
