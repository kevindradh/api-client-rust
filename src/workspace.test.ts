import { expect, it } from "vitest";
import { initialWorkspace, newDraft, workspaceReducer } from "./workspace";

it("tracks local changes and keeps the response target tied to the sent draft", () => {
  const initial = initialWorkspace();
  const request = { ...initial.draft.request, url: "https://example.test/one" };
  const edited = workspaceReducer(initial, { type: "edit", request });
  expect(edited.dirty).toBe(true);
  const target = { method: request.method, url: request.url };
  const sending = workspaceReducer(edited, { type: "exchange", exchange: { status: "sending", target } });
  const editedAgain = workspaceReducer(sending, {
    type: "edit", request: { ...request, url: "https://example.test/two" },
  });
  const saved = workspaceReducer(editedAgain, { type: "saved", id: 1, name: "Two" });
  expect(saved.dirty).toBe(false);
  expect(saved.draft).toMatchObject({ id: 1, name: "Two" });
  const failed = workspaceReducer(saved, {
    type: "exchange", exchange: { status: "error", target, error: { code: "TIMEOUT", message: "Timed out." } },
  });
  expect(failed.exchange).toMatchObject({ status: "error", target: { url: "https://example.test/one" } });
  expect(workspaceReducer(failed, { type: "open", draft: newDraft() }).dirty).toBe(false);
});
