import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { optionalAvatarUrl, validateProfile } from "../src/lib/profile.js";
import { getDataOrThrow, getSupabaseConfig } from "../src/lib/supabase.js";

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
        process.env.SUPABASE_URL
        && (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY),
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

test("profile validation normalizes username and optional details", () => {
  assert.deepEqual(validateProfile({
    username: "RahmadSriyanto",
    full_name: "Rahmad Sriyanto",
    phone: "",
    address: "Jakarta",
    bio: "Pelanggan Venserf",
  }), {
    username: "rahmadsriyanto",
    full_name: "Rahmad Sriyanto",
    phone: null,
    address: "Jakarta",
    bio: "Pelanggan Venserf",
  });
});

test("profile validation rejects invalid usernames and oversized details", () => {
  assert.throws(() => validateProfile({
    username: "nama pengguna",
    full_name: "Rahmad Sriyanto",
  }), /Username harus/);
  assert.throws(() => validateProfile({
    username: "rahmad",
    full_name: "Rahmad Sriyanto",
    bio: "x".repeat(501),
  }), /Bio maksimal/);
});

test("avatar accepts compact data image when Storage is unavailable", () => {
  const inline = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==\n";
  assert.equal(optionalAvatarUrl(inline), inline.trim());
  assert.equal(optionalAvatarUrl(""), null);
  assert.throws(() => optionalAvatarUrl("javascript:alert(1)"), /http/);
  assert.throws(() => optionalAvatarUrl("x".repeat(180_001)), /180000/);
});

test("Supabase configuration accepts legacy anon key", () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousPublishable = process.env.SUPABASE_PUBLISHABLE_KEY;
  const previousAnon = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = "  https://example.supabase.co  ";
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_ANON_KEY = "  legacy-key  ";
  try {
    assert.deepEqual(getSupabaseConfig(), {
      url: "https://example.supabase.co",
      key: "legacy-key",
    });
  } finally {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousPublishable === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = previousPublishable;
    if (previousAnon === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousAnon;
  }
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
