import type { AppError, HttpResponse, Method, RequestDraft, Template } from "./types";

export type Target = { method: Method; url: string };
export type Exchange =
  | { status: "idle" }
  | { status: "sending"; target: Target }
  | { status: "result"; target: Target; response: HttpResponse }
  | { status: "error"; target: Target; error: AppError };

export type Draft = Omit<Template, "id"> & { id: number | null };
export interface Workspace {
  draft: Draft;
  dirty: boolean;
  exchange: Exchange;
}

export type Action =
  | { type: "edit"; request: RequestDraft }
  | { type: "rename"; name: string }
  | { type: "open"; draft: Draft }
  | { type: "saved"; id: number; name: string }
  | { type: "exchange"; exchange: Exchange };

export function newDraft(): Draft {
  return {
    id: null,
    name: "Untitled request",
    request: { method: "GET", url: "", query: [], headers: [], bodyMode: "none", body: "" },
  };
}

export function initialWorkspace(): Workspace {
  return { draft: newDraft(), dirty: false, exchange: { status: "idle" } };
}

export function workspaceReducer(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "edit":
      return { ...state, draft: { ...state.draft, request: action.request }, dirty: true };
    case "rename":
      return { ...state, draft: { ...state.draft, name: action.name }, dirty: true };
    case "open":
      return { ...state, draft: action.draft, dirty: false };
    case "saved":
      return { ...state, draft: { ...state.draft, id: action.id, name: action.name }, dirty: false };
    case "exchange":
      return { ...state, exchange: action.exchange };
  }
}
