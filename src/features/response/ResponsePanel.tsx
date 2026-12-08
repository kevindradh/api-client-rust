import { Tabs } from "radix-ui";
import { useMemo, useState } from "react";
import CodeEditor from "../../CodeEditor";
import type { HttpResponse } from "../../types";
import type { Exchange } from "../../workspace";
import { prettyJson } from "./prettyJson";

function ResponseDetails({ response }: { response: HttpResponse }) {
  const [tab, setTab] = useState("body");
  const [raw, setRaw] = useState(false);
  const jsonSyntax = response.bodyKind === "text" && (
    response.headers.some(({ name, value }) => name === "content-type" && /(?:\/|\+)json(?:\s*;|\s*$)/i.test(value))
    || /^\s*[[{]/.test(response.body)
  );
  const formatted = useMemo(() => {
    return jsonSyntax && !response.truncated ? prettyJson(response.body) : null;
  }, [jsonSyntax, response.body, response.truncated]);

  return (
    <Tabs.Root value={tab} onValueChange={setTab} className="pane-tabs">
      <div className="tab-bar">
        <Tabs.List aria-label="Response data" className="tabs">
          <Tabs.Trigger value="body">Body</Tabs.Trigger>
          <Tabs.Trigger value="headers">Headers <small>{response.headers.length}</small></Tabs.Trigger>
        </Tabs.List>
        {tab === "body" && formatted !== null && (
          <div className="viewer-switch" role="group" aria-label="Body display">
            <button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>Pretty</button>
            <button type="button" aria-pressed={raw} onClick={() => setRaw(true)}>Raw</button>
          </div>
        )}
      </div>
      <Tabs.Content value="body" className="pane-content response-body">
        {response.truncated && <p className="inline-notice" id="response-truncated">Preview truncated at 1 MiB.</p>}
        {response.bodyKind === "empty" && <p className="editor-note">The response has no body.</p>}
        {response.bodyKind === "unsupported" && (
          <p className="editor-note">The response contains binary data or an unsupported encoding.</p>
        )}
        {response.bodyKind === "text" && (
          <CodeEditor label="Response body" jsonSyntax={jsonSyntax}
            describedBy={response.truncated ? "response-truncated" : undefined}
            value={!raw && formatted !== null ? formatted : response.body} />
        )}
      </Tabs.Content>
      <Tabs.Content value="headers" className="pane-content response-content">
        {response.headers.length === 0 ? <p className="editor-note">No response headers.</p> : (
          <table className="response-headers">
            <thead><tr><th scope="col">Header</th><th scope="col">Value</th></tr></thead>
            <tbody>{response.headers.map(({ name, value, redacted }, index) => (
              <tr key={index}><th scope="row">{name}</th><td>{redacted ? "Hidden" : value}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}

export default function ResponsePanel({ exchange, sendShortcut }: { exchange: Exchange; sendShortcut: string }) {
  return (
    <section className="workspace-pane response-pane" aria-labelledby="response-title">
      <header className="pane-heading">
        <h2 id="response-title">Response</h2>
        <div className="response-metrics" role="status" aria-atomic="true">
          {exchange.status === "sending" && <span className="sr-only">Waiting for the server…</span>}
          {exchange.status === "result" && <>
            <span className="http-status" data-family={Math.floor(exchange.response.status / 100)}>
              {exchange.response.status} {exchange.response.reason}
            </span>
            <span>{exchange.response.durationMs.toLocaleString()} ms</span>
            <span title="Preview size">{exchange.response.previewBytes.toLocaleString()} B<span className="sr-only"> preview</span></span>
          </>}
        </div>
      </header>
      {exchange.status === "result" && <ResponseDetails response={exchange.response} />}
      {exchange.status === "idle" && (
        <div className="response-state">
          <p>No response yet</p>
          <p>Enter a URL, then press <kbd>{sendShortcut}</kbd> or select Send.</p>
        </div>
      )}
      {exchange.status === "sending" && (
        <div className="response-state"><p>Sending request</p><p>Waiting for the server…</p></div>
      )}
      {exchange.status === "error" && (
        <div className="response-state response-error" role="alert">
          <p>Request failed</p><p id="response-error">{exchange.error.message}</p>
        </div>
      )}
      {exchange.status !== "idle" && (
        <footer className="pane-footer response-origin"
          title={`${exchange.target.method} ${exchange.target.url}`}>
          <span className="method-label" data-method={exchange.target.method}>{exchange.target.method}</span>
          <span>{exchange.target.url || "No URL"}</span>
        </footer>
      )}
    </section>
  );
}
