import { Tabs } from "radix-ui";
import { useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import CodeEditor from "../../CodeEditor";
import Icon from "../../Icon";
import { allowsBody, isSensitiveHeader, methods } from "../../types";
import type { AppError, BodyMode, HeaderRow, Method, QueryRow, RequestDraft } from "../../types";
import { maxQueryRows, moveUrlQuery } from "./queryParams";

function updateRow<Row>(rows: Row[], index: number, row: Row) {
  return rows.map((item, position) => position === index ? row : item);
}

function blankRow(): QueryRow {
  return { name: "", value: "", enabled: true };
}

function RowInputs({
  kind, index, row, hidden, controls, onChange, onRemove,
}: {
  kind: "Parameter" | "Header";
  index: number;
  row: QueryRow;
  hidden?: boolean;
  controls?: ReactNode;
  onChange: (row: QueryRow) => void;
  onRemove: () => void;
}) {
  const label = `${kind} ${index + 1}`;
  return (
    <>
      <input aria-label={`Enable ${label}`} type="checkbox" checked={row.enabled}
        onChange={(event) => onChange({ ...row, enabled: event.target.checked })} />
      <input aria-label={`${label} name`} placeholder="Name"
        value={row.name} spellCheck={false} autoComplete="off"
        onChange={(event) => onChange({ ...row, name: event.target.value })} />
      <input aria-label={`${label} value`} placeholder="Value" type={hidden ? "password" : "text"}
        value={row.value} spellCheck={false} autoComplete="off"
        onChange={(event) => onChange({ ...row, value: event.target.value })} />
      {controls}
      <button type="button" className="icon-button" aria-label={`Remove ${label}`} title={`Remove ${label}`}
        onClick={onRemove}><Icon name="close" /></button>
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
  const visibility = revealed ? "Hide value" : "Show value";
  return (
    <div className="pair-grid pair-row header-grid" data-enabled={row.enabled}>
      <RowInputs kind="Header" index={index} row={row} hidden={session && !revealed}
        onChange={(next) => {
          if (next.name !== row.name) setRevealed(false);
          onChange({ ...next, sessionOnly: row.sessionOnly || isSensitiveHeader(next.name) });
        }}
        controls={
          <>
            {sensitive ? (
              <span className="storage-state locked" title="Sensitive header · always session-only">
                <Icon name="lock" /> Session
                <span className="sr-only"> only, sensitive header</span>
              </span>
            ) : (
              <button type="button" className="storage-state" aria-pressed={!session}
                aria-label={`Save header ${index + 1} value with template`}
                title={session ? "Save value with template" : "Keep value for this session only"}
                onClick={() => {
                  setRevealed(false);
                  onChange({ ...row, sessionOnly: !row.sessionOnly });
                }}>{session ? "Session" : "Saved"}</button>
            )}
            {session ? (
              <button type="button" className="icon-button" aria-label={`${visibility} for header ${index + 1}`}
                title={visibility} onClick={() => setRevealed(!revealed)}>
                <Icon name={revealed ? "eyeOff" : "eye"} />
              </button>
            ) : <span />}
          </>
        }
        onRemove={onRemove} />
    </div>
  );
}

export function RequestBar({ request, onChange, error, disabled, sending, sendRef, sendShortcut }: {
  request: RequestDraft;
  onChange: (request: RequestDraft) => void;
  error?: AppError;
  disabled: boolean;
  sending: boolean;
  sendRef: Ref<HTMLButtonElement>;
  sendShortcut: string;
}) {
  return (
    <div className="request-bar">
      <div className="url-composer">
        <div className="select-field method-select" data-method={request.method}>
          <select aria-label="HTTP method" value={request.method} disabled={disabled}
            onChange={(event) => onChange({ ...request, method: event.target.value as Method })}>
            {methods.map((method) => <option key={method}>{method}</option>)}
          </select>
          <Icon name="chevron" />
        </div>
        <input className="url-input" aria-label="Request URL" aria-invalid={error?.field === "url"}
          aria-describedby={error?.field === "url" ? "response-error" : undefined}
          placeholder="https://api.example.com/resource" value={request.url} disabled={disabled}
          spellCheck={false} autoComplete="off" inputMode="url"
          onChange={(event) => onChange({ ...request, url: event.target.value })}
          onBlur={() => {
            const next = moveUrlQuery(request);
            if (next !== request) onChange(next);
          }}
          onPaste={(event) => {
            const { value, selectionStart, selectionEnd } = event.currentTarget;
            const pasted = event.clipboardData.getData("text");
            const url = value.slice(0, selectionStart ?? 0) + pasted + value.slice(selectionEnd ?? value.length);
            const next = { ...request, url };
            const imported = moveUrlQuery(next);
            if (imported === next) return;
            event.preventDefault();
            onChange(imported);
          }} />
      </div>
      <button className="button primary" type="submit" ref={sendRef}
        disabled={disabled || sending} aria-keyshortcuts="Meta+Enter Control+Enter"
        title={sending ? undefined : `Send request (${sendShortcut})`}>
        {sending ? "Sending…" : "Send"}
        {!sending && <kbd className="send-shortcut" aria-hidden="true">{sendShortcut}</kbd>}
      </button>
    </div>
  );
}

function PairColumns({ headers = false }: { headers?: boolean }) {
  return (
    <div className={`pair-grid pair-columns${headers ? " header-grid" : ""}`} aria-hidden="true">
      <span>On</span><span>Name</span><span>Value</span>{headers && <span>Storage</span>}
    </div>
  );
}

export default function RequestEditor({ request, onChange, error, disabled }: {
  request: RequestDraft;
  onChange: (request: RequestDraft) => void;
  error?: AppError;
  disabled: boolean;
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
    <Tabs.Root value={tab} onValueChange={setTab} className="pane-tabs">
      <div className="tab-bar">
        <Tabs.List aria-label="Request options" className="tabs">
          <Tabs.Trigger type="button" value="params">Params{request.query.length > 0 && <small>{request.query.length}</small>}</Tabs.Trigger>
          <Tabs.Trigger type="button" value="headers">Headers{request.headers.length > 0 && <small>{request.headers.length}</small>}</Tabs.Trigger>
          <Tabs.Trigger type="button" value="body">Body</Tabs.Trigger>
        </Tabs.List>
      </div>
      <Tabs.Content value="params" className="pane-content">
        <fieldset disabled={disabled}>
          <PairColumns />
          {request.query.map((row, index) => (
            <div className="pair-grid pair-row" key={index} data-enabled={row.enabled}>
              <RowInputs kind="Parameter" index={index} row={row}
                onChange={(next) => onChange({ ...request, query: updateRow(request.query, index, next) })}
                onRemove={() => onChange({ ...request, query: request.query.filter((_, position) => position !== index) })} />
            </div>
          ))}
          <div className="pair-tools">
            <button type="button" className="button quiet" disabled={request.query.length >= maxQueryRows}
              onClick={() => onChange({ ...request, query: [...request.query, blankRow()] })}>
              <Icon name="add" /> Add parameter
            </button>
            <p>Appended to the URL in order.</p>
          </div>
        </fieldset>
      </Tabs.Content>
      <Tabs.Content value="headers" className="pane-content">
        <fieldset disabled={disabled}>
          <PairColumns headers />
          {request.headers.map((row, index) => (
            <HeaderEditor key={headerKeys[index]} row={row} index={index}
              onChange={(next) => onChange({ ...request, headers: updateRow(request.headers, index, next) })}
              onRemove={() => {
                setHeaderKeys(headerKeys.filter((_, position) => position !== index));
                onChange({ ...request, headers: request.headers.filter((_, position) => position !== index) });
              }} />
          ))}
          <div className="pair-tools">
            <button type="button" className="button quiet" disabled={request.headers.length >= 128}
              onClick={() => {
                setHeaderKeys([...headerKeys, nextHeaderKey.current++]);
                onChange({ ...request, headers: [...request.headers, { ...blankRow(), sessionOnly: true }] });
              }}><Icon name="add" /> Add header</button>
            <p>New header values are session-only.</p>
          </div>
        </fieldset>
      </Tabs.Content>
      <Tabs.Content value="body" className="pane-content body-content">
        {allowsBody(request.method) ? (
          <fieldset className="body-fields" disabled={disabled}>
            <div className="body-format">
              <label htmlFor="body-format">Format</label>
              <div className="select-field">
                <select id="body-format" aria-label="Body format" value={request.bodyMode}
                  onChange={(event) => onChange({ ...request, bodyMode: event.target.value as BodyMode })}>
                  <option value="none">None</option>
                  <option value="json">JSON</option>
                  <option value="text">Text</option>
                </select>
                <Icon name="chevron" />
              </div>
            </div>
            {request.bodyMode === "none" && <p className="editor-note">No request body.</p>}
            {request.bodyMode === "json" && (
              <CodeEditor label="Request body" jsonSyntax value={request.body} disabled={disabled}
                invalid={error?.field === "body"} describedBy={error?.field === "body" ? "response-error" : undefined}
                onChange={(body) => onChange({ ...request, body })} />
            )}
            {request.bodyMode === "text" && (
              <textarea className="body-input" aria-label="Request body" aria-invalid={error?.field === "body"}
                aria-describedby={error?.field === "body" ? "response-error" : undefined}
                spellCheck={false} value={request.body}
                placeholder="Enter request text" onChange={(event) => onChange({ ...request, body: event.target.value })} />
            )}
          </fieldset>
        ) : <p className="editor-note">{request.method} requests are sent without a body.</p>}
      </Tabs.Content>
    </Tabs.Root>
  );
}
