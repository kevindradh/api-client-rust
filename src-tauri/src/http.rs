use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use reqwest::header::{CONTENT_TYPE, HeaderMap, HeaderName, HeaderValue};
use reqwest::{Client, Method, Url};

use crate::models::{
    AppError, BodyKind, BodyMode, HttpResponse, MAX_BODY_BYTES, RequestDraft, ResponseHeader,
    sensitive_header,
};

#[cfg(test)]
mod tests;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

pub struct HttpClient {
    client: Client,
    busy: AtomicBool,
}

struct InFlight<'a>(&'a AtomicBool);

impl Drop for InFlight<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

impl HttpClient {
    pub fn new() -> Result<Self, reqwest::Error> {
        Self::with_timeouts(CONNECT_TIMEOUT, REQUEST_TIMEOUT)
    }

    fn with_timeouts(connect: Duration, total: Duration) -> Result<Self, reqwest::Error> {
        let client = Client::builder()
            .connect_timeout(connect)
            .timeout(total)
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .no_proxy()
            .build()?;
        Ok(Self {
            client,
            busy: AtomicBool::new(false),
        })
    }

    pub async fn send(
        &self,
        draft: RequestDraft,
        allow_insecure: bool,
    ) -> Result<HttpResponse, AppError> {
        let method = Method::from(draft.method);
        validate_sizes(&draft)?;
        let url = request_url(&draft)?;
        let mut headers = request_headers(&draft, &url, allow_insecure)?;
        let body = request_body(draft, &mut headers)?;

        self.busy
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .map_err(|_| AppError::new("BUSY", "A request is already in progress."))?;
        let _in_flight = InFlight(&self.busy);

        let mut request = self.client.request(method, url).headers(headers);
        if let Some(body) = body {
            request = request.body(body);
        }
        let started = Instant::now();
        let mut response = request.send().await.map_err(network_error)?;
        let status = response.status();
        let headers = response
            .headers()
            .iter()
            .map(|(name, value)| {
                let redacted = sensitive_header(name.as_str());
                ResponseHeader {
                    name: name.to_string(),
                    value: if redacted {
                        String::new()
                    } else {
                        String::from_utf8_lossy(value.as_bytes()).into_owned()
                    },
                    redacted,
                }
            })
            .collect();
        let text_type = response.headers().get(CONTENT_TYPE).is_none_or(|value| {
            value.to_str().is_ok_and(|value| {
                let mut parts = value.split(';');
                let media = parts.next().unwrap_or_default().trim().to_ascii_lowercase();
                let utf8 = parts.all(|parameter| {
                    parameter.split_once('=').is_none_or(|(key, encoding)| {
                        !key.trim().eq_ignore_ascii_case("charset")
                            || matches!(
                                encoding
                                    .trim()
                                    .trim_matches('"')
                                    .to_ascii_lowercase()
                                    .as_str(),
                                "utf-8" | "utf8" | "us-ascii"
                            )
                    })
                });
                utf8 && (media.starts_with("text/")
                    || matches!(media.as_str(), "application/json" | "application/xml")
                    || media.ends_with("+json")
                    || media.ends_with("+xml"))
            })
        });

        let mut bytes = Vec::new();
        let mut truncated = false;
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            let available = MAX_BODY_BYTES - bytes.len();
            bytes.extend_from_slice(&chunk[..chunk.len().min(available)]);
            if chunk.len() > available {
                truncated = true;
                break;
            }
        }
        let preview_bytes = bytes.len();
        let (body_kind, body) = body_preview(bytes, text_type, truncated);
        Ok(HttpResponse {
            status: status.as_u16(),
            reason: status.canonical_reason().unwrap_or_default().to_owned(),
            duration_ms: started.elapsed().as_millis() as u64,
            preview_bytes,
            headers,
            body_kind,
            body,
            truncated,
        })
    }
}

pub fn validate_sizes(draft: &RequestDraft) -> Result<(), AppError> {
    if draft.url.len() > 16 * 1024 {
        return Err(AppError::invalid("url", "URL is longer than 16 KiB."));
    }
    if draft.has_body() && draft.body.len() > MAX_BODY_BYTES {
        return Err(AppError::invalid("body", "Body is larger than 1 MiB."));
    }
    if draft.query.len() > 128
        || draft
            .query
            .iter()
            .map(|row| row.name.len() + row.value.len())
            .sum::<usize>()
            > 16 * 1024
    {
        return Err(AppError::invalid(
            "query",
            "Use at most 128 query rows and 16 KiB.",
        ));
    }
    if draft.headers.len() > 128
        || draft
            .headers
            .iter()
            .map(|row| row.name.len() + row.value.len())
            .sum::<usize>()
            > 64 * 1024
    {
        return Err(AppError::invalid(
            "headers",
            "Use at most 128 headers and 64 KiB.",
        ));
    }
    Ok(())
}

pub fn request_url(draft: &RequestDraft) -> Result<Url, AppError> {
    let input = draft.url.trim();
    let Some((_, authority_and_path)) = input.split_once("://") else {
        return Err(AppError::invalid(
            "url",
            "Enter an absolute HTTP or HTTPS URL.",
        ));
    };
    let authority = authority_and_path
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default();
    if authority.is_empty() || input.contains(['\\', '\r', '\n', '\t']) {
        return Err(AppError::invalid(
            "url",
            "Enter an absolute HTTP or HTTPS URL.",
        ));
    }
    let mut url = Url::parse(input)
        .map_err(|_| AppError::invalid("url", "Enter an absolute HTTP or HTTPS URL."))?;
    if !matches!(url.scheme(), "http" | "https") || !url.has_host() {
        return Err(AppError::invalid(
            "url",
            "Enter an absolute HTTP or HTTPS URL.",
        ));
    }
    if authority.contains('@') || url.fragment().is_some() {
        return Err(AppError::invalid(
            "url",
            "Remove credentials or the fragment from the URL.",
        ));
    }
    for row in draft.query.iter().filter(|row| row.enabled) {
        if row.name.is_empty() {
            return Err(AppError::invalid(
                "query",
                "Enabled query rows need a name.",
            ));
        }
        url.query_pairs_mut().append_pair(&row.name, &row.value);
    }
    if url.as_str().len() > 16 * 1024 {
        return Err(AppError::invalid(
            "query",
            "URL with encoded query exceeds 16 KiB.",
        ));
    }
    Ok(url)
}

fn request_headers(
    draft: &RequestDraft,
    url: &Url,
    allow_insecure: bool,
) -> Result<HeaderMap, AppError> {
    let mut headers = HeaderMap::new();
    for row in draft.headers.iter().filter(|row| row.enabled) {
        let name = HeaderName::from_bytes(row.name.trim().as_bytes())
            .map_err(|_| AppError::invalid("headers", "An enabled header has an invalid name."))?;
        if matches!(
            name.as_str(),
            "host"
                | "content-length"
                | "transfer-encoding"
                | "connection"
                | "upgrade"
                | "trailer"
                | "te"
                | "expect"
                | "proxy-connection"
                | "proxy-authorization"
        ) {
            return Err(AppError::invalid(
                "headers",
                "A header is reserved for the HTTP client.",
            ));
        }
        let mut value = HeaderValue::from_str(&row.value)
            .map_err(|_| AppError::invalid("headers", "An enabled header has an invalid value."))?;
        if row.session_only || sensitive_header(name.as_str()) {
            if row.value.is_empty() {
                return Err(AppError::invalid(
                    "headers",
                    "Fill in enabled session headers first.",
                ));
            }
            if url.scheme() == "http" && !allow_insecure {
                return Err(AppError::new(
                    "INSECURE_HTTP",
                    "Session headers will be sent over unencrypted HTTP.",
                ));
            }
            value.set_sensitive(true);
        }
        headers.append(name, value);
    }
    Ok(headers)
}

fn request_body(draft: RequestDraft, headers: &mut HeaderMap) -> Result<Option<String>, AppError> {
    if !draft.has_body() {
        return Ok(None);
    }
    let content_type = match draft.body_mode {
        BodyMode::None => return Ok(None),
        BodyMode::Json => {
            serde_json::from_str::<serde::de::IgnoredAny>(&draft.body)
                .map_err(|_| AppError::invalid("body", "Enter valid JSON before sending."))?;
            "application/json"
        }
        BodyMode::Text => "text/plain; charset=utf-8",
    };
    headers
        .entry(CONTENT_TYPE)
        .or_insert(HeaderValue::from_static(content_type));
    Ok(Some(draft.body))
}

fn body_preview(mut bytes: Vec<u8>, text_type: bool, truncated: bool) -> (BodyKind, String) {
    if bytes.is_empty() {
        return (BodyKind::Empty, String::new());
    }
    if !text_type || bytes.contains(&0) {
        return (BodyKind::Unsupported, String::new());
    }
    if let Err(error) = std::str::from_utf8(&bytes) {
        if !truncated || error.error_len().is_some() {
            return (BodyKind::Unsupported, String::new());
        }
        bytes.truncate(error.valid_up_to());
    }
    (
        BodyKind::Text,
        String::from_utf8(bytes).expect("validated UTF-8 preview"),
    )
}

fn network_error(error: reqwest::Error) -> AppError {
    if error.is_timeout() {
        AppError::new(
            "TIMEOUT",
            "The request timed out. The server may still have received it.",
        )
    } else if error.is_connect() {
        AppError::new(
            "CONNECT_FAILED",
            "Could not connect. Check the address, network, and TLS certificate.",
        )
    } else {
        AppError::new(
            "TRANSPORT_FAILED",
            "The HTTP exchange failed before the response could be read.",
        )
    }
}
