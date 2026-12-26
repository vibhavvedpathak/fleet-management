import { execFileSync } from "node:child_process";

// The browser tests use the demo database, so remove only what they added themselves.
export default function removeTestData() {
  const sql = ["vehicles", "cities"].map((table) => `DELETE FROM ${table} WHERE name LIKE 'E2E test %';`).join(" ");
  execFileSync("docker", ["compose", "exec", "-T", "db", "psql", "-U", "postgres", "-d", "fleet", "-c", sql], {
    cwd: "..",
  });
}
