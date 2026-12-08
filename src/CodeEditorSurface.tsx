import { history, historyKeymap, insertNewlineAndIndent, selectAll } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { Annotation, Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useLayoutEffect, useRef, useState } from "react";

const fromProps = Annotation.define<boolean>();
const jsonColors = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.propertyName, class: "code-property" },
  { tag: tags.string, class: "code-string" },
  { tag: tags.number, class: "code-number" },
  { tag: [tags.bool, tags.null], class: "code-literal" },
]));

export interface EditorProps {
  value: string;
  label: string;
  jsonSyntax: boolean;
  onChange?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  searchable?: boolean;
  wordWrap?: boolean;
}

export default function CodeEditorSurface({
  value, label, jsonSyntax, onChange, disabled = false, invalid = false, describedBy,
  searchable = false, wordWrap = false,
}: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const notify = useRef(onChange);
  const [settings] = useState(() => new Compartment());
  const editing = onChange !== undefined;

  useLayoutEffect(() => {
    notify.current = onChange;
  }, [onChange]);

  useLayoutEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      extensions: [
        lineNumbers(),
        EditorState.tabSize.of(2),
        jsonColors,
        keymap.of([{ key: "Mod-a", run: selectAll }]),
        searchable ? [search({ top: true }), keymap.of(searchKeymap)] : [],
        editing ? [
          history(),
          keymap.of([{ key: "Enter", run: insertNewlineAndIndent }, ...historyKeymap]),
          placeholder('{\n  "example": true\n}'),
        ] : [],
        settings.of([]),
        EditorView.updateListener.of((update) => {
          if (update.transactions.some((transaction) => transaction.docChanged && !transaction.annotation(fromProps))) {
            notify.current?.(update.state.doc.toString());
          }
        }),
      ],
    });
    view.current = editor;
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [editing, searchable, settings]);

  useLayoutEffect(() => {
    const readOnly = !editing || disabled;
    view.current?.dispatch({
      effects: settings.reconfigure([
        jsonSyntax ? json() : [],
        wordWrap ? EditorView.lineWrapping : [],
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.contentAttributes.of({
          role: "textbox",
          "aria-label": label,
          "aria-multiline": "true",
          "aria-readonly": String(readOnly),
          "aria-invalid": String(invalid),
          spellcheck: "false",
          ...(readOnly && { tabindex: disabled ? "-1" : "0" }),
          ...(disabled && { "aria-disabled": "true" }),
          ...(describedBy && { "aria-describedby": describedBy }),
        }),
      ]),
    });
  }, [describedBy, disabled, editing, invalid, jsonSyntax, label, searchable, settings, wordWrap]);

  useLayoutEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const next = editor.state.toText(value);
    if (!editor.state.doc.eq(next)) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: next },
        annotations: [fromProps.of(true), Transaction.addToHistory.of(false)],
      });
    }
  }, [value, editing, searchable]);

  return <div className="code-editor" ref={host} data-invalid={invalid} />;
}
