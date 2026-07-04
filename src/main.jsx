import React from "react";
import { createRoot } from "react-dom/client";
import App from "./reclaim_ga_app.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
