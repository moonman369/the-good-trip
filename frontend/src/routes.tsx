import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { getToken } from "./lib/api";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { TripPage } from "./pages/TripPage";
import { TripsPage } from "./pages/TripsPage";

/**
 * Only checks that a token exists, so cached trips keep working offline even with an old token.
 * An expired token is caught by the first API call (401 -> /login).
 */
export function RequireToken({ children }: { children: ReactNode }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/trips"
        element={
          <RequireToken>
            <TripsPage />
          </RequireToken>
        }
      />
      {/* The three trip views share one page that keeps all panels mounted, like the legacy file. */}
      <Route
        path="/trips/:slug"
        element={
          <RequireToken>
            <TripPage />
          </RequireToken>
        }
      >
        <Route index element={null} />
        <Route path="expenses" element={null} />
        <Route path="backup" element={null} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
