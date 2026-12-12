import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";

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
