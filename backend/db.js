// db.js — ÚNICO grupo de conexiones a PostgreSQL de todo el backend.
// (Supabase limita las conexiones: no crear otros Pool en el código.)
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const { Pool } = pg;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 8000,
  statement_timeout: 10000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 1000,
});

pool.on("error", (err) => {
  console.error("❌ Error inesperado del pool de PostgreSQL:", err.message);
});

export default pool;
