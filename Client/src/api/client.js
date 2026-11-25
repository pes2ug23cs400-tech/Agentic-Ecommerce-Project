import axios from "axios";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");

/** Access token lives in memory only (never localStorage) – the refresh cookie is httpOnly. */
let accessToken = null;
let onSessionLost = () => {};
export const setAccessToken = (t) => {
  accessToken = t;
};
export const getAccessToken = () => accessToken;
export const setSessionLostHandler = (fn) => {
  onSessionLost = fn;
};

export const api = axios.create({ baseURL: API_URL, withCredentials: true, timeout: 20000 });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing = null;
export function refreshSession() {
  // single-flight: parallel 401s share one refresh call (rotation would otherwise trip reuse detection)
  refreshing ??= axios
    .post(`${API_URL}/user/refresh`, null, { withCredentials: true, timeout: 20000 })
    .then((res) => {
      accessToken = res.data.accessToken;
      return res.data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const NO_RETRY = ["/user/login", "/user/register", "/user/refresh", "/user/logout"];
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const { config, response } = error;
    if (response?.status === 401 && config && !config._retried && !NO_RETRY.some((p) => config.url?.startsWith(p))) {
      config._retried = true;
      try {
        await refreshSession();
        config.headers.Authorization = `Bearer ${accessToken}`;
        return api(config);
      } catch {
        accessToken = null;
        onSessionLost();
      }
    }
    return Promise.reject(error);
  }
);

/** Turns any axios/network error into a short human message. */
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  if (err?.response) {
    const d = err.response.data;
    if (d?.details?.length && d.details[0]?.message && d.details[0]?.field !== undefined) {
      return d.details.map((x) => (x.field ? `${x.field}: ${x.message}` : x.message)).join("\n");
    }
    if (d?.message) return d.message;
    if (err.response.status === 429) return "Too many requests. Please wait a moment.";
    return fallback;
  }
  if (err?.code === "ECONNABORTED") return "The server took too long to respond.";
  if (err?.request) return "Cannot reach the server. Check your connection.";
  return err?.message || fallback;
}
