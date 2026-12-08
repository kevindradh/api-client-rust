use tauri::{State, async_runtime::spawn_blocking};

use crate::http::HttpClient;
use crate::models::{AppError, HttpResponse, RequestDraft, SaveRequest, SavedRequest, Summary};
use crate::storage::Storage;

#[tauri::command]
pub async fn send_request(
    client: State<'_, HttpClient>,
    request: RequestDraft,
    allow_insecure: bool,
) -> Result<HttpResponse, AppError> {
    client.send(request, allow_insecure).await
}

async fn storage_task<T: Send + 'static>(
    storage: State<'_, Storage>,
    operation: impl FnOnce(Storage) -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    let storage = storage.inner().clone();
    spawn_blocking(move || operation(storage))
        .await
        .map_err(|_| {
            AppError::new(
                "STORAGE_FAILED",
                "The local library operation did not finish.",
            )
        })?
}

#[tauri::command]
pub async fn list_requests(storage: State<'_, Storage>) -> Result<Vec<Summary>, AppError> {
    storage_task(storage, |storage| storage.list()).await
}

#[tauri::command]
pub async fn get_request(storage: State<'_, Storage>, id: i64) -> Result<SavedRequest, AppError> {
    storage_task(storage, move |storage| storage.get(id)).await
}

#[tauri::command]
pub async fn save_request(
    storage: State<'_, Storage>,
    input: SaveRequest,
) -> Result<i64, AppError> {
    storage_task(storage, move |storage| storage.save(input)).await
}

#[tauri::command]
pub async fn delete_request(storage: State<'_, Storage>, id: i64) -> Result<(), AppError> {
    storage_task(storage, move |storage| storage.delete(id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use tauri::WebviewWindowBuilder;
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{INVOKE_KEY, get_ipc_response, mock_builder};
    use tauri::webview::InvokeRequest;

    #[test]
    fn ipc_round_trip_and_capability_scope() {
        let directory = tempfile::tempdir().unwrap();
        let app = mock_builder()
            .manage(Storage::new(directory.path()))
            .manage(HttpClient::new().unwrap())
            .invoke_handler(tauri::generate_handler![
                super::send_request,
                super::list_requests,
                super::get_request,
                super::save_request,
                super::delete_request
            ])
            .build(crate::app_context())
            .unwrap();
        let main = WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let other = WebviewWindowBuilder::new(&app, "other", Default::default())
            .build()
            .unwrap();
        // Tauri serves the bundled app from `tauri://localhost` on Unix and
        // `http://tauri.localhost` on Windows.
        let local = if cfg!(windows) {
            "http://tauri.localhost/"
        } else {
            "tauri://localhost/"
        };
        let invoke = |window: &tauri::WebviewWindow<_>, origin: &str, command: &str, body| {
            get_ipc_response(
                window,
                InvokeRequest {
                    cmd: command.into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: origin.parse().unwrap(),
                    body: InvokeBody::Json(body),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.to_string(),
                },
            )
            .map(|body| body.deserialize::<Value>().unwrap())
        };

        assert_eq!(
            invoke(&main, local, "list_requests", json!({})).unwrap(),
            json!([])
        );
        let draft = json!({
            "method": "GET",
            "url": "https://example.test",
            "query": [],
            "headers": [],
            "bodyMode": "none",
            "body": ""
        });
        let id = invoke(
            &main,
            local,
            "save_request",
            json!({"input": {"id": null, "name": "Example", "request": draft}}),
        )
        .unwrap();
        let saved = invoke(&main, local, "get_request", json!({"id": id})).unwrap();
        assert_eq!(
            saved,
            json!({"id": id, "name": "Example", "request": draft})
        );
        let mut invalid = draft;
        invalid["url"] = json!("file:///no");
        let error = invoke(
            &main,
            local,
            "send_request",
            json!({"request": invalid, "allowInsecure": false}),
        )
        .unwrap_err();
        assert_eq!(error["code"], "INVALID_INPUT");
        assert_eq!(error["field"], "url");
        assert!(invoke(&other, local, "list_requests", json!({})).is_err());
        assert!(invoke(&main, "https://example.test/", "list_requests", json!({})).is_err());
    }
}
