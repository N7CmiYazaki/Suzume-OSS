import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

import { plannerScreen } from "./examples/planner";

const screens = import.meta.env.VITE_PLANNER_EXAMPLE === "true" ? [plannerScreen] : [];

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App screens={screens} />
  </React.StrictMode>,
);
