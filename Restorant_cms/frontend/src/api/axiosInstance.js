import axios from "axios";
import { clearStoredSession } from "../store/slices/authSlice";

const getResolvedBaseURL = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && typeof envUrl === "string" && !envUrl.includes("||") && envUrl.trim()) {
    return envUrl.trim();
  }

  // If in browser: if accessing from production (like vercel.app or custom domain), use cloud backend
  if (typeof window !== "undefined" && window.location) {
    const host = window.location.hostname;
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return "https://poultry-erp-backend.vercel.app/api/v1";
    }
  }

  // If built for production:
  if (import.meta.env.PROD) {
    return "https://poultry-erp-backend.vercel.app/api/v1";
  }

  // Local development default
  return "http://localhost:5000/api/v1";
};

const rawBaseURL = getResolvedBaseURL();
// Ensure baseURL ends without a trailing slash and includes /api/v1 if not present
const normalizedBaseURL = rawBaseURL.replace(/\/+$/, "");
const baseURL = normalizedBaseURL.endsWith("/api/v1")
  ? normalizedBaseURL
  : `${normalizedBaseURL}/api/v1`;

const axiosInstance = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor to attach JWT token and active business type
axiosInstance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const activeBusiness = localStorage.getItem("activeBusiness") || "poultry";
    config.headers["x-business-type"] = activeBusiness;

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors gracefully
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // If unauthorized, clear auth and allow app/routes to redirect
      if (window.location.pathname !== "/login") {
        clearStoredSession();
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default axiosInstance;
