import "dotenv/config";
import { createApp } from "./app.js";
import { initFirebaseAdmin } from "./config/firebase.js";
import { getEnv } from "./config/env.js";
async function main() {
  console.log("LiquorFlow API starting…");

  const env = getEnv();
  console.log(
    `Environment OK (firebase=${env.FIREBASE_PROJECT_ID}, database=firestore, port=${env.PORT})`,
  );

  initFirebaseAdmin();
  console.log("Firebase Admin initialized");

  const app = createApp();

  app.listen(env.PORT, env.HOST, () => {
    console.log(
      `LiquorFlow API listening on ${env.HOST}:${env.PORT} (database=firestore, firebase=${env.FIREBASE_PROJECT_ID})`,
    );
  });
}

function safeStartupError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const redacted = message.replace(
    /-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/g,
    "[private-key-redacted]",
  );

  if (/Invalid environment configuration/i.test(message)) {
    return `${message}

Render → Environment: set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, and CLIENT_ORIGIN.`;
  }

  if (/private key|PEM|credential/i.test(message)) {
    return `${redacted}

Firebase private key issue. On Render, paste the full multiline secret (BEGIN…END) or use \\n between lines in FIREBASE_PRIVATE_KEY.`;
  }

  return redacted;
}

main().catch((err) => {
  console.error("Failed to start server:", safeStartupError(err));
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", safeStartupError(reason));
  process.exit(1);
});
