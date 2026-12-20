let csrfToken;
export function setCsrf(token) {
  csrfToken = token;
}
export async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  if (body && !(body instanceof FormData))
    headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/v1${path}`, {
    method,
    credentials: "same-origin",
    headers,
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error?.message ?? "Request failed");
    error.status = response.status;
    error.fields = data.error?.fields;
    throw error;
  }
  return data;
}

export async function all(path) {
  const rows = [];
  while (true) {
    const { items } = await api(path + "?limit=100&offset=" + rows.length);
    rows.push(...items);
    if (items.length < 100) return rows;
  }
}
