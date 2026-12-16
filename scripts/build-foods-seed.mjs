#!/usr/bin/env node
// Builds the starter food database for NutriSnap.
//
// Inputs
//   scripts/data/usda-foods.json  common foods picked from USDA FoodData Central (SR Legacy)
//   scripts/data/bd-foods.json    common Bangladeshi foods and dishes (estimates, to be checked)
//   the USDA SR Legacy JSON file  (download once, see below)
//
// Outputs
//   supabase/seed/foods_seed.sql  run it in the Supabase SQL Editor (safe to re-run: it upserts)
//   docs/bd-foods-checklist.md    every Bangladeshi row, for checking against the official table
//
// Usage (PowerShell, from the project folder):
//   1. Download "SR Legacy" JSON from https://fdc.nal.usda.gov/download-datasets
//      (FoodData_Central_sr_legacy_food_json_2018-04.zip, ~13 MB) and unzip it anywhere.
//   2. node scripts/build-foods-seed.mjs --usda "C:\path\to\FoodData_Central_sr_legacy_food_json_2018-04.json"
//
// No API keys or Supabase secrets are needed: the output is plain SQL.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const usdaArg = args.indexOf('--usda') >= 0 ? args[args.indexOf('--usda') + 1] : process.env.USDA_SR_LEGACY_JSON;

const problems = [];
const warnings = [];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const round1 = (n) => Math.round(n * 10) / 10;

/** Calories from macros: 4 kcal/g protein and available carbs, 2 kcal/g fibre, 9 kcal/g fat. */
export function caloriesFromMacros({ protein_g, carbs_g, fat_g, fibre_g }) {
  return Math.round(4 * protein_g + 4 * Math.max(carbs_g - fibre_g, 0) + 2 * fibre_g + 9 * fat_g);
}

function checkRow(row, label) {
  const limits = { calories: 950, protein_g: 100, carbs_g: 100, fat_g: 100, fibre_g: 100 };
  for (const [key, max] of Object.entries(limits)) {
    const v = row[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) problems.push(`${label}: ${key}=${v} is out of range`);
  }
  if (row.protein_g + row.carbs_g + row.fat_g > 101) problems.push(`${label}: protein+carbs+fat is over 100 g per 100 g`);
  if (row.fibre_g > row.carbs_g + 0.01) problems.push(`${label}: fibre is more than total carbs`);
  if (!(row.serving_size > 0) || !row.serving_unit) problems.push(`${label}: missing serving size/unit`);
  // Sanity check: stated calories vs macros (Atwater). Large gaps usually mean a typo.
  const expected = 4 * row.protein_g + 4 * row.carbs_g + 9 * row.fat_g;
  if (expected > 40 && Math.abs(row.calories - expected) / expected > 0.2) {
    warnings.push(`${label}: ${row.calories} kcal vs ~${Math.round(expected)} from macros`);
  }
}

const sqlText = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const sqlArray = (arr) => (arr.length ? `array[${arr.map(sqlText).join(', ')}]::text[]` : `'{}'::text[]`);
const sqlNum = (n) => (n === null || n === undefined ? 'null' : String(n));

// ---------------------------------------------------------------------------
// USDA
// ---------------------------------------------------------------------------
function loadUsda() {
  if (!usdaArg) {
    console.error('Missing --usda <path to FoodData_Central_sr_legacy_food_json_*.json>. See the comment at the top of this file.');
    process.exit(1);
  }
  const all = JSON.parse(fs.readFileSync(usdaArg, 'utf8')).SRLegacyFoods;
  if (!Array.isArray(all)) throw new Error('That file does not look like the SR Legacy JSON (no SRLegacyFoods list).');
  const picks = JSON.parse(fs.readFileSync(path.join(root, 'scripts/data/usda-foods.json'), 'utf8')).foods;

  const nutrient = (food, ...numbers) => {
    for (const num of numbers) {
      const n = food.foodNutrients.find((x) => x.nutrient?.number === num);
      if (n && typeof n.amount === 'number') return n.amount;
    }
    return undefined;
  };

  const rows = [];
  for (const [name, pattern, servingSize, servingUnit, localNames] of picks) {
    const re = new RegExp(pattern);
    const matches = all.filter((f) => re.test(f.description));
    if (matches.length !== 1) {
      problems.push(`USDA "${name}": pattern matched ${matches.length} foods`);
      continue;
    }
    const f = matches[0];
    const kj = nutrient(f, '268');
    const row = {
      name,
      local_names: localNames,
      country_code: null,
      category: f.foodCategory?.description ?? null,
      serving_size: servingSize,
      serving_unit: servingUnit,
      calories: Math.round(nutrient(f, '208') ?? (kj !== undefined ? kj / 4.184 : NaN)),
      protein_g: round1(nutrient(f, '203') ?? 0),
      carbs_g: round1(nutrient(f, '205') ?? 0),
      fat_g: round1(nutrient(f, '204') ?? 0),
      fibre_g: round1(nutrient(f, '291') ?? 0),
      source: 'usda',
      source_ref: String(f.fdcId),
      verified: true,
      _usda_description: f.description,
    };
    checkRow(row, `USDA "${name}"`);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Bangladesh
// ---------------------------------------------------------------------------
function loadBd() {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'scripts/data/bd-foods.json'), 'utf8'));
  const seen = new Set();
  const rows = [];
  for (const entry of data.foods) {
    // Optional 11th element: where the values were checked, e.g. "FCTB 2013 code 0123". Marks the row verified.
    const [ref, name, localNames, category, servingSize, servingUnit, protein_g, carbs_g, fat_g, fibre_g, checkedAgainst] = entry;
    const verified = typeof checkedAgainst === 'string' && checkedAgainst.trim().length > 0;
    if (seen.has(ref)) problems.push(`BD duplicate ref ${ref}`);
    seen.add(ref);
    const row = {
      name,
      local_names: localNames,
      country_code: 'BD',
      category,
      serving_size: servingSize,
      serving_unit: servingUnit,
      protein_g,
      carbs_g,
      fat_g,
      fibre_g,
      calories: caloriesFromMacros({ protein_g, carbs_g, fat_g, fibre_g }),
      source: 'estimate',
      source_ref: ref,
      verified,
    };
    checkRow(row, `BD "${name}"`);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------
function toSql(rows) {
  const cols = [
    'name', 'local_names', 'country_code', 'category', 'serving_size', 'serving_unit',
    'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'source', 'source_ref', 'verified',
  ];
  const values = rows.map(
    (r) =>
      `  (${[
        sqlText(r.name), sqlArray(r.local_names), sqlText(r.country_code), sqlText(r.category),
        sqlNum(r.serving_size), sqlText(r.serving_unit), sqlNum(r.calories), sqlNum(r.protein_g),
        sqlNum(r.carbs_g), sqlNum(r.fat_g), sqlNum(r.fibre_g), sqlText(r.source), sqlText(r.source_ref),
        r.verified ? 'true' : 'false',
      ].join(', ')})`,
  );
  const update = cols.filter((c) => !['source', 'source_ref'].includes(c)).map((c) => `${c} = excluded.${c}`);
  return [
    '-- NutriSnap starter food database. Generated by scripts/build-foods-seed.mjs: do not edit by hand.',
    `-- ${rows.length} foods. Safe to run again: existing rows are updated.`,
    '-- Run it in the Supabase SQL Editor after the 20261218090000_foods.sql migration.',
    '',
    `insert into public.foods (${cols.join(', ')}) values`,
    values.join(',\n'),
    'on conflict (source, source_ref) do update set',
    `  ${update.join(',\n  ')};`,
    '',
  ].join('\n');
}

function toChecklist(rows) {
  const lines = [
    '# Bangladeshi foods: values to check',
    '',
    'Generated by `scripts/build-foods-seed.mjs` from `scripts/data/bd-foods.json`. Every row below',
    'is an **estimate** until checked. Check each against the Food Composition Table for Bangladesh',
    '(see [food-database.md](food-database.md)), correct its numbers in `bd-foods.json`, add an 11th',
    'element saying what you checked it against (e.g. `"FCTB 2013 code 0123"`), then re-run the script',
    'and the generated SQL. Rows with that note are marked verified (✓ below).',
    '',
    'Values are per 100 g as served. kcal is calculated from the macros.',
    '',
    '| ✓ | Food | Local names | Serving | kcal | Protein | Carbs | Fat | Fibre |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.verified ? '✓' : '☐'} | ${r.name} | ${r.local_names.join(', ')} | ${r.serving_size} g (1 ${r.serving_unit}) | ${r.calories} | ${r.protein_g} | ${r.carbs_g} | ${r.fat_g} | ${r.fibre_g} |`,
    );
  }
  return lines.join('\n') + '\n';
}

const usda = loadUsda();
const bd = loadBd();
const rows = [...usda, ...bd];

for (const w of warnings) console.warn('warning:', w);
if (problems.length) {
  for (const p of problems) console.error('error:', p);
  console.error(`\n${problems.length} problem(s): nothing written.`);
  process.exit(1);
}

fs.mkdirSync(path.join(root, 'supabase/seed'), { recursive: true });
fs.writeFileSync(path.join(root, 'supabase/seed/foods_seed.sql'), toSql(rows));
fs.writeFileSync(path.join(root, 'docs/bd-foods-checklist.md'), toChecklist(bd));
console.log(`USDA foods: ${usda.length}`);
console.log(`Bangladeshi foods: ${bd.length}`);
console.log(`Wrote supabase/seed/foods_seed.sql (${rows.length} rows) and docs/bd-foods-checklist.md`);
