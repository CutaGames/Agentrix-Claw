#!/usr/bin/env node
/**
 * C-121 sign lane: the EXPO_PUBLIC_* switches of the Android formal release-film build, for the iOS TestFlight build.
 *
 * The single source is the `build` job env of .github/workflows/build-apk.yml. This evaluates each value for a
 * build/mobile-release-film-* ref name exactly as GitHub would (startsWith, !, &&, ||, parentheses, string literals;
 * anything else is refused), then applies the same "Staging switch guard" the Android job runs for that prefix:
 * every name on the release-film refuse list, EXPO_PUBLIC_STAGING_SWITCH and EXPO_PUBLIC_PHONE_DEVICE_KEY must be
 * empty, and no .env* file in the build directory may set any EXPO_PUBLIC_* name (Babel inlines those too).
 *
 *   node release-film-env.mjs --workflow <build-apk.yml> [--ref build/mobile-release-film-ios] [--check-dir <dir>] [--out <file>]
 *
 * --out writes `export NAME='value'` lines for every EXPO_PUBLIC_* name of the job (empty ones included, as in CI).
 * Prints names only. Exit 2 on any refusal.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RELEASE_FILM_PREFIX = "build/mobile-release-film-";

/** The `build` job's env block as [name, raw value] pairs, in file order. */
export function parseBuildEnv(text) {
  const lines = text.split(/\r?\n/);
  const job = lines.findIndex((l) => /^  build:\s*$/.test(l));
  if (job < 0) throw new Error("no `build:` job in the workflow");
  let i = lines.findIndex((l, n) => n > job && /^    env:\s*$/.test(l));
  if (i < 0) throw new Error("no env block in the build job");
  const out = [];
  for (i += 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(#.*)?$/.test(line)) continue;
    if (!/^      \S/.test(line)) break; // back to the job level (outputs:, steps:)
    const m = /^      ([A-Z][A-Z0-9_]*):\s*(.*?)\s*$/.exec(line);
    if (!m) throw new Error(`unexpected env line: ${line.trim().slice(0, 80)}`);
    out.push([m[1], m[2]]);
  }
  if (out.length === 0) throw new Error("empty env block");
  return out;
}

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const rest = expr.slice(i);
    let m;
    if ((m = /^\s+/.exec(rest))) { i += m[0].length; continue; }
    if ((m = /^startsWith\(\s*github\.ref_name\s*,\s*'([^']*)'\s*\)/.exec(rest))) { tokens.push({ t: "starts", v: m[1] }); i += m[0].length; continue; }
    if ((m = /^'([^']*)'/.exec(rest))) { tokens.push({ t: "str", v: m[1] }); i += m[0].length; continue; }
    if (rest.startsWith("&&")) { tokens.push({ t: "&&" }); i += 2; continue; }
    if (rest.startsWith("||")) { tokens.push({ t: "||" }); i += 2; continue; }
    if (rest[0] === "!" ) { tokens.push({ t: "!" }); i += 1; continue; }
    if (rest[0] === "(" || rest[0] === ")") { tokens.push({ t: rest[0] }); i += 1; continue; }
    throw new Error(`unsupported expression at: ${rest.slice(0, 40)}`);
  }
  return tokens;
}

/** Evaluate one `${{ ... }}` body for a ref name. Same short-circuit value semantics as GitHub (and JavaScript). */
export function evaluate(expr, refName) {
  const tokens = tokenize(expr);
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (t) => {
    const tok = tokens[pos];
    if (!tok || (t && tok.t !== t)) throw new Error(`expected ${t || "a value"} in: ${expr}`);
    pos += 1;
    return tok;
  };
  const primary = () => {
    const tok = take();
    if (tok.t === "starts") return refName.startsWith(tok.v);
    if (tok.t === "str") return tok.v;
    if (tok.t === "!") return !primary();
    if (tok.t === "(") { const v = or(); take(")"); return v; }
    throw new Error(`unexpected ${tok.t} in: ${expr}`);
  };
  const and = () => { let v = primary(); while (peek()?.t === "&&") { take(); const r = primary(); v = v && r; } return v; };
  const or = () => { let v = and(); while (peek()?.t === "||") { take(); const r = and(); v = v || r; } return v; };
  const value = or();
  if (pos !== tokens.length) throw new Error(`trailing tokens in: ${expr}`);
  return value;
}

/** Every env value of the build job for a ref, as the string GitHub would put into the environment. */
export function jobEnv(text, refName) {
  const env = {};
  for (const [name, raw] of parseBuildEnv(text)) {
    const m = /^\$\{\{\s*(.*?)\s*\}\}$/.exec(raw);
    let v = m ? evaluate(m[1], refName) : raw.replace(/^'(.*)'$/, "$1");
    if (typeof v === "boolean") v = v ? "true" : "false";
    env[name] = String(v);
  }
  return env;
}

/** The release-film refuse list from the "Staging switch guard" step (names without the EXPO_PUBLIC_ prefix). */
export function refuseList(text) {
  const at = text.indexOf(`${RELEASE_FILM_PREFIX}*)`);
  if (at < 0) throw new Error("no release-film case in the Staging switch guard");
  const m = /for v in ([A-Z0-9_ ]+); do/.exec(text.slice(at));
  if (!m) throw new Error("no refuse list after the release-film case");
  return m[1].trim().split(/\s+/);
}

/** Problems that would make the Android guard refuse this build (empty list = fine). */
export function guardProblems(text, env) {
  const problems = [];
  for (const name of refuseList(text)) if (env[`EXPO_PUBLIC_${name}`]) problems.push(`EXPO_PUBLIC_${name} is set`);
  for (const name of ["EXPO_PUBLIC_STAGING_SWITCH", "EXPO_PUBLIC_PHONE_DEVICE_KEY"]) if (env[name]) problems.push(`${name} is set`);
  if (env.RELEASE_SIGNING !== "true") problems.push("RELEASE_SIGNING is not true (not a formal build)");
  // O-27 (1.5.4): no navigator switch any more (the four-zone IA is the only one); a workflow that sets one again is refused.
  for (const name of ["EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA", "EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA"]) if (name in env) problems.push(`${name} is set again (O-27)`);
  return problems;
}

/** .env* files in dir that set any EXPO_PUBLIC_* name. */
export function dotenvProblems(dir) {
  const problems = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(".env")) continue;
    let text = "";
    try { text = readFileSync(join(dir, name), "utf8"); } catch { continue; }
    if (/^\s*(export\s+)?EXPO_PUBLIC_[A-Z0-9_]+=/m.test(text)) problems.push(`${name} sets EXPO_PUBLIC_* names`);
  }
  return problems;
}

function main(argv) {
  const arg = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
  const workflow = arg("--workflow");
  const ref = arg("--ref") || `${RELEASE_FILM_PREFIX}ios`;
  const out = arg("--out");
  const checkDir = arg("--check-dir");
  if (!workflow) { console.error("usage: release-film-env.mjs --workflow <build-apk.yml> [--ref <ref>] [--check-dir <dir>] [--out <file>]"); return 2; }
  if (!ref.startsWith(RELEASE_FILM_PREFIX)) { console.error(`[release-film] refusing: ref ${ref} is not ${RELEASE_FILM_PREFIX}*`); return 2; }
  const text = readFileSync(workflow, "utf8");
  const env = jobEnv(text, ref);
  const problems = [...guardProblems(text, env), ...(checkDir ? dotenvProblems(checkDir) : [])];
  if (problems.length) { console.error(`[release-film] refusing: ${problems.join("; ")}`); return 2; }
  const expo = Object.entries(env).filter(([k]) => k.startsWith("EXPO_PUBLIC_"));
  for (const [k, v] of expo) if (!/^[A-Za-z0-9_.-]*$/.test(v)) { console.error(`[release-film] refusing: ${k} has an unexpected value`); return 2; }
  const on = expo.filter(([, v]) => v === "1").map(([k]) => k.replace("EXPO_PUBLIC_", ""));
  const zero = expo.filter(([, v]) => v === "0").map(([k]) => k.replace("EXPO_PUBLIC_", ""));
  const empty = expo.filter(([, v]) => v === "").map(([k]) => k.replace("EXPO_PUBLIC_", ""));
  console.log(`[release-film] ref ${ref}: ${expo.length} EXPO_PUBLIC_* names from the Android build job`);
  console.log(`[release-film] on (${on.length}): ${on.join(" ")}`);
  console.log(`[release-film] 0 (${zero.length}): ${zero.join(" ")}`);
  console.log(`[release-film] empty (${empty.length}): ${empty.join(" ")}`);
  console.log(`[release-film] guard: refuse list (${refuseList(text).length}) empty, staging switch and phone device key empty`);
  if (out) writeFileSync(out, expo.map(([k, v]) => `export ${k}='${v}'\n`).join(""), { mode: 0o644 });
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
