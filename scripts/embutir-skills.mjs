// Copia o texto das skills (plugin/skills/*/SKILL.md) para dentro do plugin,
// para a função ler_skill funcionar mesmo quando o chat não carrega as skills.
import fs from "node:fs";
import path from "node:path";
const dir = "plugin/skills";
const out = {};
for (const nome of fs.readdirSync(dir)) {
  const f = path.join(dir, nome, "SKILL.md");
  if (!fs.existsSync(f)) continue;
  out[nome] = fs.readFileSync(f, "utf8").replace(/^---[\s\S]*?---\s*/, "").trim();
}
fs.writeFileSync("src/skills-embutidas.ts", "// GERADO por scripts/embutir-skills.mjs: não editar\nexport const SKILLS: Record<string, string> = " + JSON.stringify(out, null, 1) + ";\n");
console.log("skills embutidas:", Object.keys(out).join(", "));
