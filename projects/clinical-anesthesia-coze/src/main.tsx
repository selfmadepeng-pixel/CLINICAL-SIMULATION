import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installApiTokenBridge } from "./lib/api-token-bridge";
import App from "./App";
import "./index.css";

installApiTokenBridge();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
