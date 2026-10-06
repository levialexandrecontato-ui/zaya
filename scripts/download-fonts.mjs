import { mkdir, writeFile } from "node:fs/promises";
await mkdir("public/fonts", { recursive: true });
for (const [filename, url] of [
  ["lilita-one.ttf", "https://raw.githubusercontent.com/google/fonts/main/ofl/lilitaone/LilitaOne-Regular.ttf"],
  ["dm-sans.ttf", "https://raw.githubusercontent.com/google/fonts/main/ofl/dmsans/DMSans%5Bopsz,wght%5D.ttf"],
  ["lilita-one-OFL.txt", "https://raw.githubusercontent.com/google/fonts/main/ofl/lilitaone/OFL.txt"],
  ["dm-sans-OFL.txt", "https://raw.githubusercontent.com/google/fonts/main/ofl/dmsans/OFL.txt"],
]) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
  await writeFile(`public/fonts/${filename}`, new Uint8Array(await response.arrayBuffer()));
  console.log(filename);
}
