import { AlertDialog, DropdownMenu } from "radix-ui";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Group, Panel, Separator } from "react-resizable-panels";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { api, appError } from "./ipc";
import {
  applyFontSize, applyTheme, editorFontSizes, readFontSize, readTheme, saveFontSize, saveTheme,
} from "./appearance";
import type { Theme } from "./appearance";
import RequestEditor, { RequestBar } from "./features/requests/RequestEditor";
import { moveUrlQuery, responseTargetUrl } from "./features/requests/queryParams";
import ResponsePanel from "./features/response/ResponsePanel";
import Icon from "./Icon";
import WorkspacePanes from "./WorkspacePanes";
import type { RequestDraft, Summary } from "./types";
import { initialWorkspace, newDraft, workspaceReducer } from "./workspace";

type Confirmation =
  | { type: "switch"; id: number | null }
  | { type: "delete"; id: number; name: string }
  | { type: "http"; request: RequestDraft }
  | { type: "close" };

const isMac = navigator.platform.startsWith("Mac");
const saveShortcut = isMac ? "⌘S" : "Ctrl+S";
const sendShortcut = isMac ? "⌘ Enter" : "Ctrl+Enter";

function navigateLibrary(event: KeyboardEvent<HTMLUListElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
  const index = buttons.findIndex((button) => button === event.target);
  if (index < 0) return;
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : index + (event.key === "ArrowDown" ? 1 : -1);
  event.preventDefault();
  buttons[next]?.focus();
}

export default function App() {
  const [workspace, dispatch] = useReducer(workspaceReducer, undefined, initialWorkspace);
  const { draft, dirty, exchange } = workspace;
  const [library, setLibrary] = useState<Summary[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [editKey, setEditKey] = useState(0);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [fontSize, setFontSize] = useState(readFontSize);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const actionLock = useRef(false);
  const listLock = useRef(false);
  const sendLock = useRef(false);
  const dialogOpener = useRef<HTMLElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const menuAction = useRef<"rename" | "delete" | null>(null);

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

  const confirm = useCallback((action: Confirmation,
    opener: HTMLElement | null = document.activeElement instanceof HTMLElement ? document.activeElement : null) => {
    dialogOpener.current = opener;
    setConfirmation(action);
  }, []);

  const closeWindow = useCallback(() => getCurrentWindow().destroy(), []);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void getCurrentWindow().onCloseRequested((event) => {
      if (confirmation || !dirty) {
        // Keep the window open while another dialog is already asking for a decision.
        if (confirmation) event.preventDefault();
        return;
      }
      event.preventDefault();
      confirm({ type: "close" });
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [confirm, confirmation, dirty]);

  useEffect(() => {
    if (theme !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => applyTheme("system");
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [theme]);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    void getCurrentWindow().setTheme(theme === "system" ? null : theme).catch(() => {
      // The native window chrome keeps following the OS when it cannot be themed.
    });
  }, [theme]);

  function chooseTheme(next: Theme) {
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  }

  function chooseFontSize(next: number) {
    setFontSize(next);
    applyFontSize(next);
    saveFontSize(next);
  }

  function commitUrlQuery(request: RequestDraft) {
    const next = moveUrlQuery(request);
    if (next !== request) dispatch({ type: "edit", request: next });
    return next;
  }

  async function send(input: RequestDraft, allowInsecure = false) {
    if (sendLock.current) return;
    sendLock.current = true;
    const request = commitUrlQuery(input);
    const target = { method: request.method, url: responseTargetUrl(request) };
    dispatch({ type: "exchange", exchange: { status: "sending", target } });
    try {
      const response = await api.send(request, allowInsecure);
      dispatch({ type: "exchange", exchange: { status: "result", target, response } });
    } catch (error) {
      const failure = appError(error);
      if (failure.code === "INSECURE_HTTP" && !allowInsecure) {
        dispatch({ type: "exchange", exchange: { status: "idle" } });
        confirm({ type: "http", request }, sendButton.current);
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
    const id = await api.save({ id: draft.id, name, request: commitUrlQuery(draft.request) });
    dispatch({ type: "saved", id, name });
    setLibrary((items) => [{ id, name, method: draft.request.method }, ...items.filter((item) => item.id !== id)]);
  }

  async function open(id: number | null) {
    const next = id === null ? newDraft() : await api.get(id);
    dispatch({ type: "open", draft: { ...next, request: moveUrlQuery(next.request) } });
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

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const savePressed = event.key.toLowerCase() === "s";
    const sendPressed = event.key === "Enter";
    if (!savePressed && !sendPressed) return;
    event.preventDefault();
    if (event.repeat || confirmation || moreButton.current?.getAttribute("aria-expanded") === "true") return;
    if (savePressed && !savingDisabled) void libraryAction(save);
    if (sendPressed && !switchingDisabled) void send(draft.request);
  }

  const libraryPane = (
      <aside className="sidebar" aria-label="Request library">
        <div className="library-heading">
          <h1>Requests</h1>
          <div className="library-actions">
            <button className="icon-button" type="button" aria-label="Refresh saved requests"
              title="Refresh saved requests" disabled={savingDisabled} onClick={() => void loadLibrary()}>
              <Icon name="refresh" />
            </button>
            <button className="icon-button" ref={newButton} type="button" aria-label="New request"
              title="New request" disabled={switchingDisabled} onClick={() => choose(null)}>
              <Icon name="add" />
            </button>
          </div>
        </div>
        <div className="library-content">
          {libraryLoading && <p className="library-hint" role="status">Loading requests…</p>}
          {!libraryLoading && library.length === 0 && (
            <p className="library-hint">No saved requests. Save the current draft to keep it here.</p>
          )}
          <ul className="library-list" onKeyDown={navigateLibrary}>
            {library.map((item) => (
              <li key={item.id}>
                <button type="button" aria-current={draft.id === item.id ? "true" : undefined}
                  disabled={switchingDisabled} onClick={() => choose(item.id)}>
                  <span className="method-label" data-method={item.method}>{item.method}</span>
                  <span className="library-name" title={item.name}>{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="sidebar-footer">
          <div className="library-total">Local library <span>{library.length}</span></div>
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="icon-button" aria-label="Appearance and editor settings"
                title="Appearance and editor settings"><Icon name="settings" /></button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="menu appearance-menu" side="top" align="start" sideOffset={4}>
                <DropdownMenu.Label className="menu-label">Theme</DropdownMenu.Label>
                <DropdownMenu.RadioGroup aria-label="Theme" value={theme}
                  onValueChange={(value) => chooseTheme(value as Theme)}>
                  <DropdownMenu.RadioItem className="menu-item" value="light">
                    Light<DropdownMenu.ItemIndicator className="menu-check" aria-hidden="true">✓</DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                  <DropdownMenu.RadioItem className="menu-item" value="dark">
                    Dark<DropdownMenu.ItemIndicator className="menu-check" aria-hidden="true">✓</DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                  <DropdownMenu.RadioItem className="menu-item" value="system">
                    System<DropdownMenu.ItemIndicator className="menu-check" aria-hidden="true">✓</DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                </DropdownMenu.RadioGroup>
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Label className="menu-label">Editor font size</DropdownMenu.Label>
                <DropdownMenu.RadioGroup aria-label="Editor font size" value={String(fontSize)}
                  onValueChange={(value) => chooseFontSize(Number(value))}>
                  {editorFontSizes.map((size) => (
                    <DropdownMenu.RadioItem className="menu-item" key={size} value={String(size)}>
                      {size} px<DropdownMenu.ItemIndicator className="menu-check" aria-hidden="true">✓</DropdownMenu.ItemIndicator>
                    </DropdownMenu.RadioItem>
                  ))}
                </DropdownMenu.RadioGroup>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </aside>
  );

  const requestWorkspace = (
      <main className="workspace" aria-label="REST workspace">
        <header className="document-bar" aria-label="Current request">
          <input ref={nameInput} className="document-name" aria-label="Template name" value={draft.name}
            maxLength={120} disabled={libraryBusy}
            onChange={(event) => dispatch({ type: "rename", name: event.target.value })} />
          <div className="document-actions">
            <span className="document-state" data-dirty={dirty} role="status">
              {dirty ? "Unsaved" : draft.id === null ? "Draft" : "Saved"}
            </span>
            <button type="button" className="button secondary" disabled={savingDisabled}
              title={`Save request (${saveShortcut})`} aria-keyshortcuts="Meta+S Control+S"
              onClick={() => void libraryAction(save)}>Save</button>
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger asChild>
                <button className="icon-button" ref={moreButton} type="button" aria-label="Request actions"
                  title="Request actions" disabled={libraryBusy}><Icon name="more" /></button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="menu" align="end" sideOffset={4} onCloseAutoFocus={(event) => {
                  const action = menuAction.current;
                  menuAction.current = null;
                  if (!action) return;
                  event.preventDefault();
                  if (action === "rename") {
                    nameInput.current?.focus();
                    nameInput.current?.select();
                  }
                }}>
                  <DropdownMenu.Item className="menu-item" onSelect={() => { menuAction.current = "rename"; }}>
                    Rename request
                  </DropdownMenu.Item>
                  {draft.id !== null && (
                    <>
                      <DropdownMenu.Separator className="menu-separator" />
                      <DropdownMenu.Item className="menu-item danger-text" disabled={savingDisabled || switchingDisabled}
                        onSelect={() => {
                          if (draft.id === null) return;
                          menuAction.current = "delete";
                          confirm({ type: "delete", id: draft.id, name: draft.name }, moreButton.current);
                        }}>
                        Delete request…
                      </DropdownMenu.Item>
                    </>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>
        <form className="workspace-form" onSubmit={(event) => {
          event.preventDefault();
          if (!confirmation && !switchingDisabled) void send(draft.request);
        }}>
          <div className="request-toolbar">
            <RequestBar request={draft.request} error={requestError} disabled={libraryBusy}
              sending={exchange.status === "sending"} sendRef={sendButton} sendShortcut={sendShortcut}
              onChange={(request) => dispatch({ type: "edit", request })} />
            {libraryError && !confirmation && <p className="workspace-error" role="alert">{libraryError}</p>}
          </div>
          <WorkspacePanes
            request={(
              <section className="workspace-pane request-pane" aria-labelledby="request-title">
                <header className="pane-heading"><h2 id="request-title">Request</h2></header>
                <RequestEditor key={editKey} request={draft.request} error={requestError}
                  disabled={libraryBusy}
                  onChange={(request) => dispatch({ type: "edit", request })} />
                <footer className="pane-footer storage-note">
                  Save stores URL, params, body and approved headers as local plaintext.
                </footer>
              </section>
            )}
            response={<ResponsePanel exchange={exchange} sendShortcut={sendShortcut} />} />
        </form>
      </main>
  );

  return (
    <div className="app-layout" onKeyDown={handleShortcut}>
      <Group id="app-panes">
        <Panel id="library-panel" defaultSize="200px" minSize="156px" maxSize="360px"
          groupResizeBehavior="preserve-pixel-size" style={{ overflow: "hidden" }}>
          {libraryPane}
        </Panel>
        <Separator className="resize-handle" aria-label="Resize request library" title="Drag to resize the sidebar" />
        <Panel id="workspace-panel" minSize="460px" style={{ overflow: "hidden" }}>
          {requestWorkspace}
        </Panel>
      </Group>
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
              <AlertDialog.Title>{confirmation.type === "switch" || confirmation.type === "close"
                ? "Unsaved changes"
                : confirmation.type === "delete" ? "Delete request?" : "Send credentials over HTTP?"}</AlertDialog.Title>
              <AlertDialog.Description>{confirmation.type === "switch"
                ? "Save this template before switching, or discard your edits."
                : confirmation.type === "close"
                  ? "Save this template before closing, or discard your edits."
                  : confirmation.type === "delete" ? `“${confirmation.name}” will be removed from this device.`
                    : "This connection is not encrypted. Anyone who can inspect the connection may read the session header values."}</AlertDialog.Description>
              {libraryError && confirmation.type !== "http" && <p className="dialog-error" role="alert">{libraryError}</p>}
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
                {confirmation.type === "close" && <>
                  <button className="button secondary" disabled={libraryBusy}
                    onClick={() => void libraryAction(closeWindow)}>Discard</button>
                  <button className="button primary" disabled={savingDisabled}
                    onClick={() => void libraryAction(async () => {
                      await save();
                      await closeWindow();
                    })}>Save and close</button>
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
