use super::*;
use crate::models::{HeaderRow, QueryRow};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

fn draft(url: &str) -> RequestDraft {
    serde_json::from_value(serde_json::json!({
        "method": "GET",
        "url": url,
        "query": [],
        "headers": [],
        "bodyMode": "none",
        "body": "",
    }))
    .unwrap()
}

async fn listen() -> (TcpListener, String) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    (listener, url)
}

async fn read_request(socket: &mut TcpStream) -> String {
    let mut request = Vec::new();
    loop {
        request.push(socket.read_u8().await.unwrap());
        if request.ends_with(b"\r\n\r\n") {
            break;
        }
    }
    let head = std::str::from_utf8(&request).unwrap();
    let size = head
        .lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
        .map_or(0, |(_, value)| value.trim().parse::<usize>().unwrap());
    let offset = request.len();
    request.resize(offset + size, 0);
    socket.read_exact(&mut request[offset..]).await.unwrap();
    String::from_utf8(request).unwrap()
}

#[test]
fn validates_url_and_preserves_query_order() {
    for url in [
        "ftp://localhost",
        "file:///test",
        "https://user:password@localhost",
        "https://@localhost",
        "http://localhost#fragment",
        "http:///localhost",
        "http://localhost\\other",
        "localhost",
    ] {
        assert_eq!(request_url(&draft(url)).unwrap_err().field, Some("url"));
    }
    let mut request = draft("http://localhost/path?item=existing%20value");
    for (value, enabled) in [("a&b +", true), ("off", false), ("", true)] {
        request.query.push(QueryRow {
            enabled,
            name: "item".into(),
            value: value.into(),
        });
    }
    assert_eq!(
        request_url(&request).unwrap().query(),
        Some("item=existing%20value&item=a%26b+%2B&item=")
    );
}

#[tokio::test]
async fn sends_post_and_returns_non_success_status_without_following_redirects() {
    let (listener, url) = listen().await;
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let request = read_request(&mut socket).await.to_ascii_lowercase();
        assert!(request.starts_with("post /api http/1.1\r\n"));
        assert!(request.contains("\r\ncontent-type: application/json\r\n"));
        assert!(request.contains("\r\nauthorization: bearer test-marker\r\n"));
        assert!(request.contains("\r\nx-session-key: test-marker\r\n"));
        assert!(request.ends_with(r#"{"id":9007199254740993}"#));
        socket
            .write_all(
                b"HTTP/1.1 302 Found\r\nLocation: /target\r\n\
            Set-Cookie: server-secret=1\r\nSet-Cookie: server-secret=2\r\n\
            Content-Type: text/plain\r\nContent-Length: 8\r\nConnection: close\r\n\r\nredirect",
            )
            .await
            .unwrap();
    });
    let client = HttpClient::new().unwrap();
    let mut request = draft(&format!("{url}/api"));
    request.method = crate::models::Method::Post;
    request.body_mode = BodyMode::Json;
    request.body = r#"{"id":9007199254740993}"#.into();
    request.headers = [("Authorization", false), ("X-Session-Key", true)]
        .into_iter()
        .map(|(name, session_only)| HeaderRow {
            name: name.into(),
            value: if session_only {
                "test-marker"
            } else {
                "Bearer test-marker"
            }
            .into(),
            enabled: true,
            session_only,
        })
        .collect();
    let response = client.send(request, true).await.ok().unwrap();
    server.await.unwrap();
    assert_eq!(response.status, 302);
    assert_eq!(response.body, "redirect");
    let cookies: Vec<_> = response
        .headers
        .iter()
        .filter(|row| row.name == "set-cookie")
        .collect();
    assert_eq!(cookies.len(), 2);
    assert!(
        cookies
            .iter()
            .all(|row| row.redacted && row.value.is_empty())
    );

    for status in [404, 500] {
        let (listener, url) = listen().await;
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let request = read_request(&mut socket).await;
            assert!(request.starts_with("HEAD "));
            assert!(request.ends_with("\r\n\r\n"));
            socket
                .write_all(
                    format!("HTTP/1.1 {status} Test\r\nContent-Length: 0\r\n\r\n").as_bytes(),
                )
                .await
                .unwrap();
        });
        let mut request = draft(&url);
        request.method = crate::models::Method::Head;
        request.body_mode = BodyMode::Json;
        request.body = "x".repeat(MAX_BODY_BYTES + 1);
        let response = client.send(request, false).await.ok().unwrap();
        assert_eq!(response.status, status);
        assert!(matches!(response.body_kind, BodyKind::Empty));
        server.await.unwrap();
    }
}

#[tokio::test]
async fn rejects_bad_headers_json_and_unconfirmed_credentials_before_sending() {
    let (listener, url) = listen().await;
    let client = HttpClient::new().unwrap();
    for (name, value, code, field) in [
        ("Host", "other", "INVALID_INPUT", Some("headers")),
        ("X-Name", "one\r\ntwo", "INVALID_INPUT", Some("headers")),
        ("aUtHoRiZaTiOn", "Bearer marker", "INSECURE_HTTP", None),
    ] {
        let mut request = draft(&url);
        request.headers.push(HeaderRow {
            enabled: true,
            session_only: false,
            name: name.into(),
            value: value.into(),
        });
        let error = client.send(request, false).await.err().unwrap();
        assert_eq!((error.code, error.field), (code, field));
    }
    let mut request = draft(&url);
    request.method = crate::models::Method::Post;
    request.body_mode = BodyMode::Json;
    request.body = "broken".into();
    assert_eq!(
        client.send(request, false).await.err().unwrap().field,
        Some("body")
    );
    assert!(
        tokio::time::timeout(Duration::from_millis(20), listener.accept())
            .await
            .is_err()
    );
}

#[tokio::test]
async fn bounds_preview_even_without_content_length() {
    let (listener, url) = listen().await;
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        read_request(&mut socket).await;
        socket
            .write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n")
            .await
            .unwrap();
        let _ = socket.write_all(&vec![b'x'; MAX_BODY_BYTES + 1]).await;
    });
    let response = HttpClient::new()
        .unwrap()
        .send(draft(&url), false)
        .await
        .ok()
        .unwrap();
    assert!(response.truncated);
    assert_eq!(response.preview_bytes, MAX_BODY_BYTES);
    assert_eq!(response.body.len(), MAX_BODY_BYTES);
    server.await.unwrap();
}

#[tokio::test]
async fn total_timeout_covers_body_and_releases_busy_guard() {
    let (listener, url) = listen().await;
    let (started, waiting) = oneshot::channel();
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        read_request(&mut socket).await;
        socket
            .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nx")
            .await
            .unwrap();
        started.send(()).unwrap();
        std::future::pending::<()>().await;
    });
    let client = std::sync::Arc::new(
        HttpClient::with_timeouts(Duration::from_secs(1), Duration::from_millis(350)).unwrap(),
    );
    let active = {
        let client = client.clone();
        let request = draft(&url);
        tokio::spawn(async move { client.send(request, false).await })
    };
    waiting.await.unwrap();
    assert_eq!(
        client.send(draft(&url), false).await.err().unwrap().code,
        "BUSY"
    );
    assert_eq!(active.await.unwrap().err().unwrap().code, "TIMEOUT");
    assert!(!client.busy.load(Ordering::Acquire));
    server.abort();
}

#[test]
fn previews_text_without_breaking_a_truncated_utf8_character() {
    let (kind, body) = body_preview(vec![b'x', 0xe2, 0x82], true, true);
    assert!(matches!(kind, BodyKind::Text));
    assert_eq!(body, "x");
    assert!(matches!(
        body_preview(vec![0, 1], true, false).0,
        BodyKind::Unsupported
    ));
    assert!(matches!(
        body_preview(b"fake PNG".to_vec(), false, false).0,
        BodyKind::Unsupported
    ));
}
