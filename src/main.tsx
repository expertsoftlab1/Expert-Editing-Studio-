import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// In dev preview, clean up any stale dev service worker so the app never loads broken cached assets.
if (import.meta.env.DEV && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const reg of registrations) {
        if (reg.active?.scriptURL.includes("dev-sw.js") || reg.installing?.scriptURL.includes("dev-sw.js")) {
          reg.unregister().catch(() => {});
        }
      }
    })
    .catch(() => {});
}

createRoot(document.getElementById("root")!).render(<App />);
