import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

function escapeSqlLiteral(value: string): string {
  return value.replace(/'/g, "''");
}

function main(): void {
  const args = process.argv.slice(2);
  const isRemote = args.includes("--remote");
  const emailArg = args.find((a) => !a.startsWith("-"))?.trim() ?? "";

  if (!emailArg || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailArg)) {
    console.error(
      "Usage: npm run admin:grant -- <email> [--remote]\nExample: npm run admin:grant -- admin@example.com --remote",
    );
    process.exit(1);
  }

  const emailEscaped = escapeSqlLiteral(emailArg.toLowerCase());
  const nowIso = new Date().toISOString();
  const auditId = randomUUID();
  const metadataEscaped = escapeSqlLiteral(
    JSON.stringify({
      email: emailArg.toLowerCase(),
      source: "cli:admin-grant",
    }),
  );

  const sql = [
    `UPDATE users SET role = 'ADMIN', updated_at = '${nowIso}' WHERE LOWER(email) = '${emailEscaped}';`,
    `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
     SELECT '${auditId}', NULL, 'admin.grant', 'user', id, '${metadataEscaped}', '${nowIso}'
     FROM users
     WHERE LOWER(email) = '${emailEscaped}';`,
    `SELECT id, email, role FROM users WHERE LOWER(email) = '${emailEscaped}';`,
  ].join(" ");

  const targetFlag = isRemote ? "--remote" : "--local";
  console.log(
    `Granting ADMIN role to ${emailArg.toLowerCase()} on plantproject-db (${targetFlag})...`,
  );

  execFileSync(
    "npx",
    [
      "wrangler",
      "d1",
      "execute",
      "plantproject-db",
      targetFlag,
      "--command",
      sql,
    ],
    { stdio: "inherit" },
  );
}

main();
