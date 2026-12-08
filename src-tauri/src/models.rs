use serde::{Deserialize, Serialize};

pub const MAX_BODY_BYTES: usize = 1024 * 1024;

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Method {
    Get,
    Head,
    Post,
    Put,
    Patch,
    Delete,
    Options,
}

impl From<Method> for reqwest::Method {
    fn from(method: Method) -> Self {
        match method {
            Method::Get => Self::GET,
            Method::Head => Self::HEAD,
            Method::Post => Self::POST,
            Method::Put => Self::PUT,
            Method::Patch => Self::PATCH,
            Method::Delete => Self::DELETE,
            Method::Options => Self::OPTIONS,
        }
    }
}

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BodyMode {
    #[default]
    None,
    Json,
    Text,
}

#[derive(Deserialize, Serialize)]
pub struct QueryRow {
    pub name: String,
    pub value: String,
    pub enabled: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeaderRow {
    pub name: String,
    pub value: String,
    pub enabled: bool,
    pub session_only: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestDraft {
    pub method: Method,
    pub url: String,
    pub query: Vec<QueryRow>,
    pub headers: Vec<HeaderRow>,
    pub body_mode: BodyMode,
    pub body: String,
}

impl RequestDraft {
    pub fn has_body(&self) -> bool {
        !matches!(self.method, Method::Get | Method::Head)
            && !matches!(self.body_mode, BodyMode::None)
    }
}

#[derive(Deserialize)]
pub struct SaveRequest {
    pub id: Option<i64>,
    pub name: String,
    pub request: RequestDraft,
}

#[derive(Serialize)]
pub struct SavedRequest {
    pub id: i64,
    pub name: String,
    pub request: RequestDraft,
}

#[derive(Serialize)]
pub struct Summary {
    pub id: i64,
    pub name: String,
    pub method: Method,
}

#[derive(Serialize)]
pub struct ResponseHeader {
    pub name: String,
    pub value: String,
    pub redacted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BodyKind {
    Empty,
    Text,
    Unsupported,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponse {
    pub status: u16,
    pub reason: String,
    pub duration_ms: u64,
    pub preview_bytes: usize,
    pub headers: Vec<ResponseHeader>,
    pub body_kind: BodyKind,
    pub body: String,
    pub truncated: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: &'static str,
    pub message: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<&'static str>,
}

impl AppError {
    pub fn new(code: &'static str, message: &'static str) -> Self {
        Self {
            code,
            message,
            field: None,
        }
    }

    pub fn invalid(field: &'static str, message: &'static str) -> Self {
        Self {
            code: "INVALID_INPUT",
            message,
            field: Some(field),
        }
    }
}

pub fn sensitive_header(name: &str) -> bool {
    matches!(
        name.trim().to_ascii_lowercase().as_str(),
        "authorization" | "proxy-authorization" | "cookie" | "set-cookie" | "x-api-key"
    )
}
