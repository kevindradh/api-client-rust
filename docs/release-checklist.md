# Release checklist

1. Match the version in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`. Regenerate both lockfiles when the version changes. Keep the changelog current.
2. Confirm all three CI jobs pass on the candidate commit. Run **Desktop release** manually to produce installer artifacts for that commit.
3. Download the artifacts and run the checklist on fresh target environments. Record the commit, OS version/architecture, installer filename, signing/notarization status, and smoke results in the release notes.
4. Tag the same tested commit as `v<version>` and push the tag. The workflow builds the tagged artifacts and opens a **draft**. Verify the final downloads, update the release notes and changelog status, and publish the draft only after the platform gates pass.

## Packaged smoke test

Use a loopback API or a test endpoint you control. A temporary database/environment is recommended to avoid mixing fixtures with real templates.

- [ ] Install and launch the downloaded package with default OS security settings. Record installer and launch prompts, and the verified supported installation path.
- [ ] With the network disconnected, launch the app and create/open a local template. Send a loopback GET and POST JSON; verify URL/query order, status, elapsed time, response body, and repeated response headers.
- [ ] Check a `404`, an invalid URL, a deliberately delayed response, and an HTTPS endpoint with an untrusted certificate. `404` produces a response; invalid URL, timeout, and untrusted TLS produce an error. Send is enabled afterward.
- [ ] Verify a `302` does not follow the redirect, HTML appears as text, and a response above 1 MiB is marked truncated.
- [ ] Save a named template with an ordinary header approved for saving, a placeholder bearer token, and a custom session-only header. Confirm that HTTP session headers need explicit confirmation before leaving the app.
- [ ] Restart, reopen the template, and check that URL/body/query and the approved header remain while credential values are blank. Confirm no credential markers appear in the SQLite database, its companion files, or the application's output.
- [ ] Rename and delete a template. Verify that canceling deletion keeps it and the confirmed delete survives restarting the app. Verify Save / Discard / Cancel when switching away from an edited draft.
- [ ] At 1024 × 768, check the editor, Send, and the response pane. Navigate using the keyboard, including tabs, dialog cancel, and focus return.
- [ ] In the appearance menu, switch between light, dark, and system themes and change the editor font size. Restart the app and confirm both choices persist and that the window chrome matches an explicit theme.

## Platform status

Local quality checks used Rust 1.99.1 and Node.js 26.14.0. CI is configured for Rust stable and Node.js 24 LTS. Both workflow files passed `actionlint`; that check does not run the workflows.

| Target | Candidate check | Downloaded release check |
| --- | --- | --- |
| Windows 11 x64 | CI packaging pending | Pending |
| macOS Apple Silicon | Local `.dmg` checksum and ad-hoc signature verified on macOS 27.2.1. Native smoke test covered GET/POST, duplicate Send prevention, save/reopen/rename/delete, session headers, redirects, non-success status, text/empty/binary/truncated previews, untrusted TLS, and theme/font-size changes. | Pending — local artifact is ad-hoc signed and not notarized |
| Ubuntu 24.04 x64 | CI packaging pending | Pending |

If the downloaded macOS package cannot launch using a documented, supported flow, resolve signing and notarization before publishing the cross-platform release. Do not instruct users to turn off OS-wide protection.
