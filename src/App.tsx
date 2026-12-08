import { AlertDialog } from "radix-ui";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { api, appError } from "./ipc";
import RequestEditor from "./features/requests/RequestEditor";
import ResponsePanel from "./features/response/ResponsePanel";
import type { RequestDraft, Summary } from "./types";
import { initialWorkspace, newDraft, workspaceReducer } from "./workspace";

type Confirmation =
  | { type: "switch"; id: number | null }
  | { type: "delete"; id: number; name: string }
  | { type: "http"; request: RequestDraft };

export default function App() {
  const [workspace, dispatch] = useReducer(workspaceReducer, undefined, initialWorkspace);
  const { draft, dirty, exchange } = workspace;
  const [library, setLibrary] = useState<Summary[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [editKey, setEditKey] = useState(0);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const actionLock = useRef(false);
  const listLock = useRef(false);
  const sendLock = useRef(false);
  const dialogOpener = useRef<HTMLElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);

  const loadLibrary = useCallback(async () => {
    if (listLock.current) return;
    listLock.current = true;
    setLibraryLoading(true);
    setLibraryError("");
    try {
      setLibrary(await api.list());
    } catch (error) {
      setLibraryError(appError(error).message);
    } finally {
      listLock.current = false;
      setLibraryLoading(false);
    }
  }, []);

  useEffect(() => { void loadLibrary(); }, [loadLibrary]);

  function confirm(action: Confirmation) {
    dialogOpener.current = document.activeElement instanceof HTMLElement
      ? document.activeElement : null;
    setConfirmation(action);
  }

  async function send(request: RequestDraft, allowInsecure = false) {
    if (sendLock.current) return;
    sendLock.current = true;
    const target = { method: request.method, url: request.url.trim() };
    dispatch({ type: "exchange", exchange: { status: "sending", target } });
    try {
      const response = await api.send(request, allowInsecure);
      dispatch({ type: "exchange", exchange: { status: "result", target, response } });
    } catch (error) {
      const failure = appError(error);
      if (failure.code === "INSECURE_HTTP" && !allowInsecure) {
        dispatch({ type: "exchange", exchange: { status: "idle" } });
        confirm({ type: "http", request });
      } else {
        dispatch({ type: "exchange", exchange: { status: "error", target, error: failure } });
      }
    } finally {
      sendLock.current = false;
    }
  }

  async function libraryAction(operation: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setLibraryBusy(true);
    setLibraryError("");
    try {
      await operation();
      setConfirmation(null);
    } catch (error) {
      setLibraryError(appError(error).message);
    } finally {
      setLibraryBusy(false);
      actionLock.current = false;
    }
  }

  async function save() {
    const name = draft.name.trim();
    const id = await api.save({ id: draft.id, name, request: draft.request });
    dispatch({ type: "saved", id, name });
    setLibrary((items) => [{ id, name, method: draft.request.method }, ...items.filter((item) => item.id !== id)]);
  }

  async function open(id: number | null) {
    const next = id === null ? newDraft() : await api.get(id);
    dispatch({ type: "open", draft: next });
    setEditKey((key) => key + 1);
  }

  function choose(id: number | null) {
    if (id !== null && draft.id === id) return;
    if (dirty) confirm({ type: "switch", id });
    else void libraryAction(() => open(id));
  }

  async function remove(id: number) {
    await api.delete(id);
    setLibrary((items) => items.filter((item) => item.id !== id));
    await open(null);
  }

  const savingDisabled = libraryBusy || libraryLoading;
  const switchingDisabled = libraryBusy || exchange.status === "sending";
  const requestError = exchange.status === "error" ? exchange.error : undefined;

  return (
    <div className="app-layout">
      <aside className="sidebar" aria-label="Request library">
        <div className="brand"><span className="brand-mark" aria-hidden="true">→</span>
          <div><h1>API Client</h1><p>REST workspace</p></div>
        </div>
        <button className="button new-button" ref={newButton} type="button" disabled={switchingDisabled}
          onClick={() => choose(null)}>+ New request</button>
        <div className="library-heading">
          <h2>Saved requests</h2>
          <button className="icon-button refresh-button" type="button" aria-label="Refresh saved requests"
            disabled={savingDisabled} onClick={() => void loadLibrary()}>↻</button>
        </div>
        {libraryLoading && <p className="hint library-hint" role="status">Loading library…</p>}
        {!libraryLoading && library.length === 0 && (
          <p className="hint library-hint">Your saved request templates will appear here.</p>
        )}
        <ul className="library-list">
          {library.map((item) => (
            <li key={item.id}>
              <button type="button" aria-current={draft.id === item.id ? "true" : undefined}
                disabled={switchingDisabled} onClick={() => choose(item.id)}>
                <span className={`method-badge method-${item.method.toLowerCase()}`}>{item.method}</span>
                <span className="library-name" title={item.name}>{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="sidebar-footer"><span aria-hidden="true" /> Local workspace</p>
      </aside>

      <main className="workspace" aria-label="REST workspace">
        <section className="card request-card" aria-labelledby="request-title">
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!confirmation) void send(draft.request);
          }}>
            <fieldset disabled={libraryBusy}>
              <div className="panel-heading request-heading">
                <h2 id="request-title">{draft.id === null ? "New request" : "Request"}</h2>
                {dirty && <span className="dirty">Unsaved changes</span>}
              </div>
              <div className="template-bar">
                <label className="request-name">Template name
                  <input value={draft.name} maxLength={120}
                    onChange={(event) => dispatch({ type: "rename", name: event.target.value })} />
                </label>
                {draft.id !== null && (
                  <button type="button" className="button secondary danger-text" disabled={savingDisabled || switchingDisabled}
                    onClick={() => draft.id !== null && confirm({ type: "delete", id: draft.id, name: draft.name })}>Delete</button>
                )}
                <button type="button" className="button secondary" disabled={savingDisabled}
                  onClick={() => void libraryAction(save)}>Save</button>
              </div>
              <p className="hint storage-hint">Save stores the URL, query, active body and approved headers locally as plaintext. Remove secrets first.</p>
              {libraryError && <p className="error" role="alert">{libraryError}</p>}
              <RequestEditor key={editKey} request={draft.request} error={requestError}
                sending={exchange.status === "sending"}
                onChange={(request) => dispatch({ type: "edit", request })} />
            </fieldset>
          </form>
        </section>
        <ResponsePanel exchange={exchange} />
      </main>

      <AlertDialog.Root open={confirmation !== null} onOpenChange={(open) => {
        if (!open && !libraryBusy) setConfirmation(null);
      }}>
        {confirmation && (
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="dialog-overlay" />
            <AlertDialog.Content className="dialog" onCloseAutoFocus={(event) => {
              event.preventDefault();
              const opener = dialogOpener.current;
              opener?.focus();
              if (document.activeElement !== opener) newButton.current?.focus();
            }}>
              <AlertDialog.Title>{confirmation.type === "switch" ? "Unsaved changes"
                : confirmation.type === "delete" ? "Delete request?" : "Send credentials over HTTP?"}</AlertDialog.Title>
              <AlertDialog.Description>{confirmation.type === "switch"
                ? "Save this template before switching, or discard your edits."
                : confirmation.type === "delete" ? `“${confirmation.name}” will be removed from this device.`
                  : "This connection is not encrypted. Anyone who can inspect the connection may read the session header values."}</AlertDialog.Description>
              {libraryError && confirmation.type !== "http" && <p className="error" role="alert">{libraryError}</p>}
              <div className="dialog-actions">
                <AlertDialog.Cancel asChild>
                  <button className="button secondary" disabled={libraryBusy}>Cancel</button>
                </AlertDialog.Cancel>
                {confirmation.type === "switch" && <>
                  <button className="button secondary" disabled={libraryBusy}
                    onClick={() => void libraryAction(() => open(confirmation.id))}>Discard</button>
                  <button className="button primary" disabled={savingDisabled}
                    onClick={() => void libraryAction(async () => {
                      if (dirty) await save();
                      await open(confirmation.id);
                    })}>Save and continue</button>
                </>}
                {confirmation.type === "delete" && (
                  <button className="button danger" disabled={libraryBusy}
                    onClick={() => void libraryAction(() => remove(confirmation.id))}>Delete</button>
                )}
                {confirmation.type === "http" && (
                  <button className="button danger" onClick={() => {
                    setConfirmation(null);
                    void send(confirmation.request, true);
                  }}>Send anyway</button>
                )}
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        )}
      </AlertDialog.Root>
    </div>
  );
}
