// Visites de robots écartées des statistiques : la migration, ses protections et le branchement dans l'admin.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const migrationName = readdirSync(new URL("../supabase/migrations/", import.meta.url)).find(name => name.includes("robot_visits"));
const sql = migrationName ? read(`supabase/migrations/${migrationName}`) : "";

test("la migration des robots existe et ne supprime aucune donnée", () => {
  assert.ok(migrationName, "fichier de migration");
  assert.ok(!/delete\s+from\s+public\.(page_views|site_events)\b/i.test(sql), "aucune suppression de visites");
  assert.ok(!/drop\s+table|truncate/i.test(sql), "aucune table supprimée");
  assert.match(sql, /create table if not exists public\.robot_visits/);
});

test("règle de marquage : navigateur non français, une page au plus, aucune interaction, sans référent, visite de plus de 2 h", () => {
  assert.match(sql, /!~\* '\^fr'/, "les navigateurs français ne sont jamais écartés");
  assert.match(sql, /kind <> 'env'/, "aucun événement autre que l'environnement");
  assert.match(sql, /count\(\*\) from public\.page_views p where p\.visit_id = env\.visit_id\) <= 1/);
  assert.match(sql, /referrer_host is not null/);
  assert.match(sql, /interval '2 hours'/);
  assert.match(sql, /delete from public\.robot_visits r\s+where exists/, "une marque posée à tort est retirée");
});

test("les deux règles de lecture de l'administrateur masquent les visites écartées", () => {
  for (const table of ["page_views", "site_events"]) {
    const policy = sql.match(new RegExp(`create policy ${table}_admin_select on public\\.${table}[\\s\\S]*?;`))?.[0] || "";
    assert.match(policy, /private\.is_admin\(\)/, `${table} : réservé à l'administrateur`);
    assert.match(policy, new RegExp(`not exists \\(select 1 from public\\.robot_visits r where r\\.visit_id = ${table}\\.visit_id\\)`), `${table} : visites écartées masquées`);
  }
});

test("seul l'administrateur peut marquer ou lire le résumé ; les visiteurs n'ont aucun droit", () => {
  assert.match(sql, /revoke all on public\.robot_visits from anon, authenticated/);
  assert.match(sql, /revoke all on function private\.flag_robot_visits_core\(\) from public, anon, authenticated/);
  assert.match(sql, /revoke all on function public\.flag_robot_visits\(\) from public, anon/);
  assert.match(sql, /revoke all on function public\.admin_robot_summary\(timestamptz, timestamptz\) from public, anon/);
  assert.equal((sql.match(/if not \(select private\.is_admin\(\)\) then raise exception/g) || []).length, 2, "contrôle d'identité dans les deux fonctions publiques");
  assert.ok(!/grant .* to anon/i.test(sql), "rien n'est donné aux visiteurs");
});

test("l'admin marque les robots avant de calculer, affiche le résumé et ne plante pas si la fonction manque", () => {
  const stats = read("assets/js/admin-stats.js");
  assert.ok(stats.indexOf('rpc("flag_robot_visits")') > 0 && stats.indexOf('rpc("flag_robot_visits")') < stats.indexOf('rpc("admin_page_stats"'), "marquage avant les calculs");
  assert.match(stats, /try \{ const \{ error \} = await client\.rpc\("flag_robot_visits"\)[\s\S]*?catch/, "échec toléré");
  assert.match(stats, /admin_robot_summary/);
  assert.match(stats, /robots: ok\(robotsResult\)/);
  assert.match(read("assets/js/admin-stats-pages.js"), /\.\.\.robotsNote\(ctx\)/);
});
