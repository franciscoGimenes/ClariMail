/**
 * Roda o OCR real (tesseract.js, português) nos prints fictícios de
 * tests/fixtures/prints e mostra o texto que a pessoa veria para conferir.
 * Uso: npm run ocr-prints
 * Baixa os dados do idioma do CDN do tesseract.js na primeira vez.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createWorker } from "tesseract.js";
import { limparTextoOcr } from "../lib/ocr";

const pasta = join(import.meta.dirname, "..", "tests", "fixtures", "prints");
const worker = await createWorker("por", 1);
try {
  for (const nome of readdirSync(pasta).filter((n) => /\.(png|jpe?g)$/i.test(n))) {
    const { data } = await worker.recognize(join(pasta, nome));
    console.log(`\n===== ${nome} (confiança ${Math.round(data.confidence)}%) =====`);
    console.log(limparTextoOcr(data.text));
  }
} finally {
  await worker.terminate();
}
