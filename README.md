# API Client

A local-first desktop REST client built with Rust, Tauri, and React. Compose a request, inspect the response, and save the template for later. No account or service is required.

![API Client in dark mode showing a saved GET request, query parameters, and its formatted JSON response](docs/screenshot.png)

## What you can do

- Send `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS` requests to HTTP(S) endpoints, including `localhost`.
- Edit query parameters and headers, including repeated names, and send JSON or UTF-8 text bodies.
- Inspect HTTP status, elapsed time, headers, and up to 1 MiB of response body. Use **Pretty** for valid JSON or **Raw** for the original text.
- Save, rename, reopen, and delete request templates in a local library. Use custom headers for bearer tokens, cookies, and API keys.
- Use the appearance menu at the bottom of the sidebar to switch between light, dark, and system themes and set the editor font size from 12 to 16 px.

The workspace puts request options and the response side by side when there is room and stacks them when space is tight. Drag either divider to resize the sidebar or the Request and Response panes, or focus the divider with **Tab** and use the arrow keys. Closing the window with unsaved edits asks whether to save, discard, or stay. The theme follows the operating system unless you pick Light or Dark in the appearance menu. Press **⌘/Ctrl + Enter** to send and **⌘/Ctrl + S** to save.

Redirects are shown without being followed. API Client sends one request at a time, with a five-second connection timeout and a 30-second total timeout. It does not automatically retry requests, run scripts, use system proxies, or maintain cookies between requests.

## Install

When a release is available, download the package for your platform from **Releases** on GitHub. The first release targets these platforms:

| Target | Package | Installation |
| --- | --- | --- |
| Windows 11 x64 | `*-setup.exe` | Run the installer. The app requires Microsoft Edge WebView2. An unsigned installer may trigger SmartScreen. |
| macOS Apple Silicon | `.dmg` | Open the image and drag **API Client** to **Applications**. The default build is ad-hoc signed and not notarized. Check the release notes for the tested macOS versions and any Gatekeeper limitations. |
| Ubuntu 24.04 x64 | `.deb` | Install the downloaded file with the desktop package installer or `sudo apt install "./<downloaded-package>.deb"`. |

See the [release checklist](docs/release-checklist.md) for verification gates. Download-only smoke testing and local development are separate: a local build does not verify Gatekeeper behavior for a downloaded app.

## Run from source

Install **Rust stable** with rustup, **Node.js 24 LTS** with npm, and the [Tauri desktop prerequisites](https://v2.tauri.app/start/prerequisites/):

- **Windows:** Microsoft C++ Build Tools with the Desktop development with C++ workload, and WebView2.
- **macOS:** Xcode tooling. A Command Line Tools installation was sufficient for the local Apple Silicon build.
- **Ubuntu 24.04:** install the build tooling and WebKitGTK packages listed in the [CI workflow](.github/workflows/ci.yml).

```sh
npm ci
npm run tauri -- dev
```

For a quick test without a hosted API, run `python3 -m http.server 8080 --bind 127.0.0.1` in a directory containing only test files. Then send a GET to `http://127.0.0.1:8080/` from API Client.

```sh
npm run lint
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

To package locally, run one of these on the corresponding host:

```sh
npm run tauri -- build --bundles dmg -- --locked
npm run tauri -- build --bundles nsis -- --locked
npm run tauri -- build --bundles deb -- --locked
```

Without `--target`, packages are written under `src-tauri/target/release/bundle/`.

## Local data and credentials

**Save** writes templates to `requests.sqlite3` in Tauri's app-local data directory for `dev.apiclient.desktop`, typically `~/Library/Application Support/dev.apiclient.desktop` on macOS, `%LOCALAPPDATA%\dev.apiclient.desktop` on Windows, or `$XDG_DATA_HOME/dev.apiclient.desktop` (by default `~/.local/share/dev.apiclient.desktop`) on Linux.

Header values start as session-only. Explicitly approve an ordinary header to save its value. `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, and `X-API-Key` values are never written as header values by the app; fill in enabled session headers after opening a saved template. `Proxy-Authorization` is reserved and cannot be sent directly. Header names, the URL, query parameters, and the active body are stored as plaintext. Remove credentials from those fields before saving. Server responses and request history are not stored by the app.

The HTTP client accepts endpoints on private networks and loopback. HTTPS certificate and hostname verification stay enabled. Sending session headers over plain HTTP requires confirmation.

## Project

See [PLAN.md](PLAN.md) for the MVP scope, architecture, and roadmap, and [CHANGELOG.md](CHANGELOG.md) for changes. PRs should describe the behavior changed and how to verify it. Use test endpoints and placeholder credentials in issues and PRs.

Licensed under the [MIT License](LICENSE).
