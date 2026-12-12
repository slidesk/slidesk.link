import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "@/App";
import { Providers } from "@/app/providers";
import "@/styles/globals.css";

// Matomo (index.html) counts the first load; count each client-side navigation too
let lastPath = location.pathname;
router.subscribe(({ location: l }) => {
  if (l.pathname === lastPath) return;
  lastPath = l.pathname;
  // after render, so document.title is the new page's
  setTimeout(() => {
    const w = window as unknown as { _paq?: unknown[][] };
    w._paq = w._paq ?? [];
    const paq = w._paq;
    paq.push(["setCustomUrl", location.href]);
    paq.push(["setDocumentTitle", document.title]);
    paq.push(["trackPageView"]);
  }, 0);
});

// biome-ignore lint/style/noNonNullAssertion: #root always exists in index.html
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </React.StrictMode>,
);
