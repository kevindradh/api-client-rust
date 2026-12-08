import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyFontSize, applyTheme, readFontSize, readTheme } from "./appearance";
import "./styles.css";

applyTheme(readTheme());
applyFontSize(readFontSize());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
