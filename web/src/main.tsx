import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./state/AuthContext";
import { ToastProvider } from "./components/ui";
import { applyTheme, getTheme } from "./state/theme";
import App from "./App";
import "./styles.css";

applyTheme(getTheme());
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
