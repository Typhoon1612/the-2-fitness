export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || "127.0.0.1",
    databaseUrl: env.DATABASE_URL || "",
    dataDir: env.DATA_DIR || "data/db",
    signupCode: env.SIGNUP_CODE || "",
    trustProxy: env.TRUST_PROXY === "true",
  };
}
