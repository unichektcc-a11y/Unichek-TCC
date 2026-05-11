/**
 * Gera capa-prova-unicheck.html na pasta documentação (campos institucionais em branco).
 * O HTML oficial da API fica em api-unichek/capaProvaHtml.js (mesmo modelo).
 */
const fs = require("fs");
const path = require("path");
const { montarHtmlCapaProva } = require(path.join(__dirname, "..", "api-unichek", "capaProvaHtml.js"));

const html = montarHtmlCapaProva({
  materia: "",
  dataTexto: "",
  professorNome: "",
  titulo: "",
});

const out = path.join(__dirname, "capa-prova-unicheck.html");
fs.writeFileSync(out, html, "utf8");
console.log("Gerado:", out);
