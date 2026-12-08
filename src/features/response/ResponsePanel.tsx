import { Tabs } from "radix-ui";
import { useMemo, useState } from "react";
import type { HttpResponse } from "../../types";
import type { Exchange } from "../../workspace";
import { prettyJson } from "./prettyJson";

function ResponseDetails({ response }: { response: HttpResponse }) {
  const [raw, setRaw] = useState(false);
  const formatted = useMemo(() => {
    if (response.bodyKind !== "text" || response.truncated) return null;
    const jsonHeader = response.headers.some(({ name, value }) =>
      name === "content-type" && /(?:\/|\+)json(?:\s*;|\s*$)/i.test(value));
    return jsonHeader || /^\s*[[{]/.test(response.body) ? prettyJson(response.body) : null;
  }, [response]);

  return (
    <>
      <div className="response-stats">
        <span className={`status status-${Math.floor(response.status / 100)}`}>
          {response.status} {response.reason}
        </span>
        <span>{response.durationMs.toLocaleString()} ms</span>
        <span>{response.previewBytes.toLocaleString()} B preview</span>
      </div>
      {response.truncated && <p className="notice">Preview truncated at 1 MiB.</p>}
      <Tabs.Root defaultValue="body" className="response-tabs">
        <Tabs.List aria-label="Response data" className="tabs">
          <Tabs.Trigger value="body">Body</Tabs.Trigger>
          <Tabs.Trigger value="headers">Headers <small>{response.headers.length}</small></Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="body" className="response-content">
          {response.bodyKind === "empty" && <p className="hint">The response has no body.</p>}
          {response.bodyKind === "unsupported" && (
            <p className="hint">The response contains binary data or an unsupported encoding.</p>
          )}
          {response.bodyKind === "text" && (
            <>
              {formatted !== null && (
                <div className="viewer-switch" aria-label="Body display">
                  <button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>Pretty</button>
                  <button type="button" aria-pressed={raw} onClick={() => setRaw(true)}>Raw</button>
                </div>
              )}
              <pre className="payload" tabIndex={0}>{!raw && formatted !== null ? formatted : response.body}</pre>
            </>
          )}
        </Tabs.Content>
        <Tabs.Content value="headers" className="response-content">
          {response.headers.length === 0 ? <p className="hint">No response headers.</p> : (
            <table className="response-headers">
              <thead><tr><th scope="col">Header</th><th scope="col">Value</th></tr></thead>
              <tbody>{response.headers.map(({ name, value, redacted }, index) => (
                <tr key={index}><th scope="row">{name}</th><td>{redacted ? "•••• (hidden)" : value}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Tabs.Content>
      </Tabs.Root>
    </>
  );
}

export default function ResponsePanel({ exchange }: { exchange: Exchange }) {
  return (
    <section className="card response-card" aria-labelledby="response-title">
      <header className="panel-heading">
        <h2 id="response-title">Response</h2>
        {exchange.status !== "idle" && (
          <span className="response-target" title={`${exchange.target.method} ${exchange.target.url}`}>
            {exchange.target.method} {exchange.target.url}
          </span>
        )}
      </header>
      {exchange.status === "idle" && <p className="empty">Send a request to inspect its response.</p>}
      {exchange.status === "sending" && <p className="empty" role="status">Waiting for the server…</p>}
      {exchange.status === "error" && <p className="error response-error" role="alert">{exchange.error.message}</p>}
      {exchange.status === "result" && <ResponseDetails response={exchange.response} />}
    </section>
  );
}
