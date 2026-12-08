import { invoke } from "@tauri-apps/api/core";
import type { AppError, HttpResponse, RequestDraft, Summary, Template } from "./types";
import { allowsBody } from "./types";

const MAX_BODY_BYTES = 1024 * 1024;

function requestForIpc(request: RequestDraft): RequestDraft {
  if (!allowsBody(request.method) || request.bodyMode === "none") {
    return { ...request, bodyMode: "none", body: "" };
  }
  return request;
}

export const api = {
  async send(request: RequestDraft, allowInsecure: boolean) {
    if (!/^https?:\/\//i.test(request.url.trim())) {
      throw {
        code: "INVALID_INPUT",
        field: "url",
        message: "Enter an absolute HTTP or HTTPS URL.",
      } satisfies AppError;
    }
    const payload = requestForIpc(request);
    if (payload.body.length > MAX_BODY_BYTES
      || new TextEncoder().encode(payload.body).byteLength > MAX_BODY_BYTES) {
      throw { code: "INVALID_INPUT", field: "body", message: "Body is larger than 1 MiB." } satisfies AppError;
    }
    return invoke<HttpResponse>("send_request", { request: payload, allowInsecure });
  },
  list: () => invoke<Summary[]>("list_requests"),
  get: (id: number) => invoke<Template>("get_request", { id }),
  save: (input: { id: number | null; name: string; request: RequestDraft }) =>
    invoke<number>("save_request", { input: { ...input, request: requestForIpc(input.request) } }),
  delete: (id: number) => invoke<void>("delete_request", { id }),
};

export function appError(error: unknown): AppError {
  if (typeof error === "object" && error !== null && "code" in error && "message" in error
    && typeof error.code === "string" && typeof error.message === "string") {
    return {
      code: error.code,
      message: error.message,
      field: "field" in error && typeof error.field === "string" ? error.field : undefined,
    };
  }
  return {
    code: "APP_ERROR",
    message: "Could not reach the app backend. Try again from the desktop window.",
  };
}
