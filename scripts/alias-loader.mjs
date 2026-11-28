import { register } from "node:module";
import { pathToFileURL } from "node:url";

const loaderCode = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = ${JSON.stringify(process.cwd())};
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const rel = specifier.slice(2);
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
      const candidate = path.join(root, "src", rel + ext);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL) {
    const baseDir = path.dirname(fileURLToPath(context.parentURL));
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const candidate = path.resolve(baseDir, specifier + ext);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}
`;

register("data:text/javascript;base64," + Buffer.from(loaderCode).toString("base64"), pathToFileURL("./"));
