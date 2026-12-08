const paths = {
  add: "M8 3v10M3 8h10",
  chevron: "m4 6 4 4 4-4",
  close: "m4 4 8 8m0-8-8 8",
  eye: "M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Zm8.25 0a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 0 1 3.5 0Z",
  eyeOff: "M2.5 2.5l11 11M6.4 4.3C6.9 4.1 7.45 4 8 4c4.1 0 6.5 4 6.5 4a11 11 0 0 1-2.5 2.65m-2.45 1.1A6 6 0 0 1 8 12c-4.1 0-6.5-4-6.5-4a11 11 0 0 1 2.6-2.7",
  lock: "M4 7h8v6H4zM5.5 7V5a2.5 2.5 0 0 1 5 0v2",
  more: "M3 8h.01M8 8h.01M13 8h.01",
  refresh: "M13 6a5 5 0 0 0-8.5-2L2.5 6m0-3v3h3M3 10a5 5 0 0 0 8.5 2l2-2m0 3v-3h-3",
  settings: "M2.5 5h11M2.5 11h11M6 3v4M10 9v4",
};

export default function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16"
      fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2 : 1.25}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
