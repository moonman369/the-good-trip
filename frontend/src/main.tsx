import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { registerSW } from "virtual:pwa-register";
import { refreshAuth } from "./lib/app-state";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { TripPage } from "./pages/TripPage";
import "./styles.css";

registerSW({ immediate: true });
void refreshAuth();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        {/* The three trip views share one page that keeps all panels mounted, like the legacy file. */}
        <Route path="/trips/:slug" element={<TripPage />}>
          <Route index element={null} />
          <Route path="expenses" element={null} />
          <Route path="backup" element={null} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
