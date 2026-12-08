import { Tabs } from "radix-ui";
import { useRef, useState } from "react";
import { allowsBody, isSensitiveHeader, methods } from "../../types";
import type { AppError, BodyMode, HeaderRow, Method, QueryRow, RequestDraft } from "../../types";

function updateRow<Row>(rows: Row[], index: number, row: Row) {
  return rows.map((item, position) => position === index ? row : item);
}

function blankRow(): QueryRow {
  return { name: "", value: "", enabled: true };
}

function RowInputs({
  kind, index, row, hidden, onChange, onRemove,
}: {
  kind: "Parameter" | "Header";
  index: number;
  row: QueryRow;
  hidden?: boolean;
  onChange: (row: QueryRow) => void;
  onRemove: () => void;
}) {
  const label = `${kind} ${index + 1}`;
  return (
    <>
      <input aria-label={`Enable ${label}`} type="checkbox" checked={row.enabled}
        onChange={(event) => onChange({ ...row, enabled: event.target.checked })} />
      <input aria-label={`${label} name`} placeholder={kind === "Header" ? "Header name" : "Key"}
        value={row.name} spellCheck={false} autoComplete="off"
        onChange={(event) => onChange({ ...row, name: event.target.value })} />
      <input aria-label={`${label} value`} placeholder="Value" type={hidden ? "password" : "text"}
        value={row.value} spellCheck={false} autoComplete="off"
        onChange={(event) => onChange({ ...row, value: event.target.value })} />
      <button type="button" className="icon-button" aria-label={`Remove ${label}`} onClick={onRemove}>×</button>
    </>
  );
}

function HeaderEditor({ row, index, onChange, onRemove }: {
  row: HeaderRow;
  index: number;
  onChange: (row: HeaderRow) => void;
  onRemove: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const sensitive = isSensitiveHeader(row.name);
  const session = sensitive || row.sessionOnly;
  return (
    <div className="header-row">
      <div className="pair-row">
        <RowInputs kind="Header" index={index} row={row} hidden={session && !revealed}
          onChange={(next) => {
            if (next.name !== row.name) setRevealed(false);
            onChange({ ...next, sessionOnly: row.sessionOnly || isSensitiveHeader(next.name) });
          }}
          onRemove={onRemove} />
      </div>
      <div className="header-controls">
        <label>
          <input type="checkbox" checked={!session} disabled={sensitive}
            onChange={(event) => {
              setRevealed(false);
              onChange({ ...row, sessionOnly: !event.target.checked });
            }} />
          Save value with template
        </label>
        {session && <button type="button" className="text-button" onClick={() => setRevealed(!revealed)}>
          {revealed ? "Hide value" : "Show value"}
        </button>}
      </div>
    </div>
  );
}

export default function RequestEditor({ request, onChange, error, sending }: {
  request: RequestDraft;
  onChange: (request: RequestDraft) => void;
  error?: AppError;
  sending: boolean;
}) {
  const [tab, setTab] = useState("params");
  const [visibleError, setVisibleError] = useState(error);
  if (visibleError !== error) {
    setVisibleError(error);
    if (error?.field === "query") setTab("params");
    if (error?.field === "headers") setTab("headers");
    if (error?.field === "body") setTab("body");
  }

  // Row keys follow list edits so a revealed value never transfers to a different header.
  const [headerKeys, setHeaderKeys] = useState(() => request.headers.map((_, index) => index));
  const nextHeaderKey = useRef(request.headers.length);

  return (
    <>
      <div className="request-bar">
        <select aria-label="HTTP method" value={request.method}
          onChange={(event) => onChange({ ...request, method: event.target.value as Method })}>
          {methods.map((method) => <option key={method}>{method}</option>)}
        </select>
        <input aria-label="Request URL" aria-invalid={error?.field === "url"} type="text"
          placeholder="https://api.example.com/resource" value={request.url}
          spellCheck={false} autoComplete="off" inputMode="url"
          onChange={(event) => onChange({ ...request, url: event.target.value })} />
        <button className="button primary send-button" type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
      <Tabs.Root value={tab} onValueChange={setTab} className="editor-tabs">
        <Tabs.List aria-label="Request options" className="tabs">
          <Tabs.Trigger type="button" value="params">Params {request.query.length > 0 && <small>{request.query.length}</small>}</Tabs.Trigger>
          <Tabs.Trigger type="button" value="headers">Headers {request.headers.length > 0 && <small>{request.headers.length}</small>}</Tabs.Trigger>
          <Tabs.Trigger type="button" value="body">Body</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="params" className="editor-panel">
          <p className="hint">Enabled parameters are appended to the URL in order.</p>
          {request.query.map((row, index) => (
            <div className="pair-row" key={index}>
              <RowInputs kind="Parameter" index={index} row={row}
                onChange={(next) => onChange({ ...request, query: updateRow(request.query, index, next) })}
                onRemove={() => onChange({ ...request, query: request.query.filter((_, position) => position !== index) })} />
            </div>
          ))}
          <button type="button" className="button secondary" disabled={request.query.length >= 128}
            onClick={() => onChange({ ...request, query: [...request.query, blankRow()] })}>+ Add parameter</button>
        </Tabs.Content>
        <Tabs.Content value="headers" className="editor-panel">
          <p className="hint">Header values are session-only by default. Use HTTPS for credentials.</p>
          {request.headers.map((row, index) => (
            <HeaderEditor key={headerKeys[index]} row={row} index={index}
              onChange={(next) => onChange({ ...request, headers: updateRow(request.headers, index, next) })}
              onRemove={() => {
                setHeaderKeys(headerKeys.filter((_, position) => position !== index));
                onChange({ ...request, headers: request.headers.filter((_, position) => position !== index) });
              }} />
          ))}
          <button type="button" className="button secondary" disabled={request.headers.length >= 128}
            onClick={() => {
              setHeaderKeys([...headerKeys, nextHeaderKey.current++]);
              onChange({ ...request, headers: [...request.headers, { ...blankRow(), sessionOnly: true }] });
            }}>+ Add header</button>
        </Tabs.Content>
        <Tabs.Content value="body" className="editor-panel">
          {allowsBody(request.method) ? (
            <>
              <label className="body-label">Body format
                <select value={request.bodyMode}
                  onChange={(event) => onChange({ ...request, bodyMode: event.target.value as BodyMode })}>
                  <option value="none">None</option>
                  <option value="json">JSON</option>
                  <option value="text">Text</option>
                </select>
              </label>
              {request.bodyMode !== "none" && (
                <textarea aria-label="Request body" aria-invalid={error?.field === "body"} rows={5}
                  spellCheck={false} value={request.body}
                  placeholder={request.bodyMode === "json" ? '{ "example": true }' : "Enter request text"}
                  onChange={(event) => onChange({ ...request, body: event.target.value })} />
              )}
            </>
          ) : <p className="hint">{request.method} requests are sent without a body.</p>}
        </Tabs.Content>
      </Tabs.Root>
    </>
  );
}
