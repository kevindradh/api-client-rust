import { Group, Panel, Separator } from "react-resizable-panels";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

const STACKED_BELOW = 860;

export default function WorkspacePanes({ request, response }: { request: ReactNode; response: ReactNode }) {
  const group = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);

  useLayoutEffect(() => {
    const element = group.current;
    if (!element) return;
    const update = () => setStacked(element.clientWidth < STACKED_BELOW);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Group id="request-response" className="workspace-panes" elementRef={group}
      orientation={stacked ? "vertical" : "horizontal"}>
      <Panel id="request-panel" defaultSize={stacked ? "40%" : "45%"}
        minSize={stacked ? "145px" : "300px"} style={{ overflow: "hidden" }}>
        {request}
      </Panel>
      <Separator className="resize-handle" aria-label="Resize request and response panels"
        title="Drag to resize Request and Response" />
      <Panel id="response-panel" minSize={stacked ? "150px" : "300px"} style={{ overflow: "hidden" }}>
        {response}
      </Panel>
    </Group>
  );
}
