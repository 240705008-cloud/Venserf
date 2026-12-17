export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(request, response) {
  const { createApp } = await import("../backend/src/app.js");
  return createApp()(request, response);
}