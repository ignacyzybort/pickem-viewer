#!/usr/bin/env node
// Extracts playoff winners from a Wikipedia Major page's bracket template.
//
// Usage: node fetch_playoffs.js <Wikipedia page title> [out.json]
const fs = require('fs');
const { fetchWikitext, parsePlayoffBracket } = require('./lib/wiki');

const title = process.argv[2];
const out = process.argv[3];
if (!title) {
  console.error('usage: node fetch_playoffs.js <Wikipedia page title> [out.json]');
  process.exit(1);
}

const wikitext = fetchWikitext(title);
if (!wikitext) {
  console.error(`page not found: ${title}`);
  process.exit(1);
}
const bracket = parsePlayoffBracket(wikitext);
if (!bracket) {
  console.log('NO BRACKET FOUND');
  process.exit(0);
}
if (out) fs.writeFileSync(out, JSON.stringify(bracket, null, 2));
console.log(`QF:   ${(bracket.qf || []).join(', ')}`);
console.log(`SF:   ${(bracket.sf || []).join(', ')}`);
console.log(`Final: ${bracket.final || '?'}`);
