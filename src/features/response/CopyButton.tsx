import { useEffect, useState } from "react";

export default function CopyButton({ label, value }: { label: string; value: string }) {
  const [feedback, setFeedback] = useState<{ message: string } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 1600);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ message: "Copied" });
    } catch {
      setFeedback({ message: "Copy failed" });
    }
  }

  return (
    <>
      <button type="button" className="copy-button" aria-label={label} title={label} onClick={() => void copy()}>
        {feedback?.message ?? "Copy"}
      </button>
      <span className="sr-only" role="status">{feedback?.message}</span>
    </>
  );
}
