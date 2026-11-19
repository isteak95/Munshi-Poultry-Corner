import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { Toaster } from "react-hot-toast";
import store from "./store/store.js";
import { LanguageProvider } from "./context/LanguageContext.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import "./index.css";
import { installBangladeshTimeZone } from "./utils/bdTime.js";
import { installAppFonts } from "./utils/printFonts.js";
import { installPrintEngine } from "./utils/printEngine.js";

installBangladeshTimeZone();
installAppFonts();
installPrintEngine();
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Provider store={store}>
      <AuthProvider>
        <LanguageProvider>
          <App />
          <Toaster position="top-right" reverseOrder={false} />
        </LanguageProvider>
      </AuthProvider>
    </Provider>
  </StrictMode>
);
