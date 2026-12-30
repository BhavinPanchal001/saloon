import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./router/AppRouter";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { ConfirmProvider } from "./components/ui/ConfirmProvider";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ConfirmProvider><RouterProvider router={router} /></ConfirmProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
