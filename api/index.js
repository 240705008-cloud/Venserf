let appPromise;

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(request, response) {
  // Satu app dipakai ulang selama instance Vercel masih hangat, supaya
  // state rate-limit dan middleware tidak dibuat ulang setiap request.
  if (!appPromise) {
    appPromise = import("../backend/src/app.js").then(({ createApp }) => createApp());
  }
  const app = await appPromise;
  return app(request, response);
}
