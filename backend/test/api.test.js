import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { getDataOrThrow } from "../src/lib/supabase.js";

async function withServer(run) {
  const server = createApp().listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

test("health endpoint reports server and configuration status", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(await response.json(), {
      status: "ok",
      supabaseConfigured: Boolean(
        process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
      ),
    });
  });
});

test("protected API endpoints reject requests without a session", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: "Silakan masuk terlebih dahulu.",
    });
  });
});

test("unknown API endpoints return a JSON 404", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/not-found`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: "Endpoint API tidak ditemukan.",
    });
  });
});

test("API rate limit returns 429 after the allowed request count", async () => {
  await withServer(async (baseUrl) => {
    let response;
    for (let request = 0; request < 121; request += 1) {
      response = await fetch(`${baseUrl}/api/health`);
    }
    assert.equal(response.status, 429);
    assert.deepEqual(await response.json(), {
      error: "Terlalu banyak permintaan. Silakan coba lagi sebentar.",
    });
  });
});

test("database errors are logged by code without leaking details to clients", () => {
  assert.throws(
    () => getDataOrThrow({
      data: null,
      error: { code: "42501", message: "private schema detail" },
    }),
    (error) => error.status === 403 && !error.message.includes("private schema detail"),
  );
});

test("CORS allows the configured Vercel origin and rejects other origins", async () => {
  const previousOrigins = process.env.FRONTEND_ORIGINS;
  process.env.FRONTEND_ORIGINS = "https://venserf.vercel.app";
  try {
    await withServer(async (baseUrl) => {
      const allowed = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: "https://venserf.vercel.app" },
      });
      assert.equal(
        allowed.headers.get("access-control-allow-origin"),
        "https://venserf.vercel.app",
      );

      const rejected = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: "https://other.example" },
      });
      assert.equal(rejected.headers.get("access-control-allow-origin"), null);
    });
  } finally {
    if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS;
    else process.env.FRONTEND_ORIGINS = previousOrigins;
  }
});
