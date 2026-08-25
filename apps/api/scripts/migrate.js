#!/usr/bin/env node
'use strict';

/**
 * Migration runner using TypeORM programmatic API.
 * Works reliably in monorepo environments where the TypeORM CLI has issues.
 *
 * Usage:
 *   node scripts/migrate.js run      — apply pending migrations
 *   node scripts/migrate.js revert   — undo last applied migration
 *   node scripts/migrate.js show     — list pending migrations
 *   node scripts/migrate.js generate — generate migration from entity diff
 */

const path = require('node:path');

async function loadDataSource() {
  // Load .env from apps/api/ (one level up from scripts/)
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

  const ds = require('../dist-migrations/data-source.js').default;
  await ds.initialize();
  return ds;
}

async function run() {
  const ds = await loadDataSource();
  try {
    const pending = await ds.showMigrations();
    if (!pending) {
      console.log('No pending migrations.');
      return;
    }
    const executed = await ds.runMigrations();
    console.log(`Applied ${executed.length} migration(s):`);
    for (const m of executed) {
      console.log(`  - ${m.name}`);
    }
  } finally {
    await ds.destroy();
  }
}

async function revert() {
  const ds = await loadDataSource();
  try {
    const pending = await ds.showMigrations();
    if (pending) {
      console.log('No applied migrations to revert.');
      return;
    }
    await ds.undoLastMigration();
    console.log('Last migration reverted.');
  } finally {
    await ds.destroy();
  }
}

async function show() {
  const ds = await loadDataSource();
  try {
    const pending = await ds.showMigrations();
    if (pending) {
      console.log('There are pending migrations.');
    } else {
      console.log('No pending migrations.');
    }
  } finally {
    await ds.destroy();
  }
}

async function generate() {
  console.log(
    'For migration generation, use TypeORM CLI directly:\n' +
      '  npx tsc -p tsconfig.cli.json\n' +
      '  npx typeorm migration:generate -d dist-migrations/data-source.js dist-migrations/src/migrations/MigrationName'
  );
}

const command = process.argv[2];
const commands = { run, revert, show, generate };

if (!command || !commands[command]) {
  console.error(`Usage: node scripts/migrate.js <${Object.keys(commands).join('|')}>`);
  process.exit(1);
}

commands[command]().catch((err) => {
  console.error('Migration error:', err.message);
  process.exit(1);
});
