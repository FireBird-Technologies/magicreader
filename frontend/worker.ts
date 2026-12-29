// Serves the built app from dist/ and forwards /api and /media to the backend,
// the same job the Vite dev proxy does locally.

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  BACKEND_URL: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/media/")) {
      const target = new URL(url.pathname + url.search, env.BACKEND_URL);
      return fetch(
        new Request(target, {
          method: request.method,
          headers: request.headers,
          body: request.body,
          redirect: "manual",
        }),
      );
    }

    return env.ASSETS.fetch(request);
  },
};
