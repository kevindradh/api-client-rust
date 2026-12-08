import { lazy, Suspense } from "react";
import type { EditorProps } from "./CodeEditorSurface";

const EditorSurface = lazy(() => import("./CodeEditorSurface"));

export default function CodeEditor(props: EditorProps) {
  return (
    <Suspense fallback={<p className="editor-note" role="status">Loading code editor…</p>}>
      <EditorSurface {...props} />
    </Suspense>
  );
}
