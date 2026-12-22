import * as fs from 'fs';
import * as path from 'path';
import type { QueryInterface } from 'sequelize';
import { createSequelizeInstance } from './data-source';

interface MigrationModule {
  up: (queryInterface: QueryInterface) => Promise<void>;
  down: (queryInterface: QueryInterface) => Promise<void>;
}

async function ensureMetaTable(sequelize: ReturnType<typeof createSequelizeInstance>) {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS "sequelize_meta" (
      "name" character varying(255) NOT NULL,
      CONSTRAINT "PK_sequelize_meta_name" PRIMARY KEY ("name")
    )
  `);
}

async function getAppliedMigrations(
  sequelize: ReturnType<typeof createSequelizeInstance>,
): Promise<string[]> {
  const [rows] = await sequelize.query(`SELECT "name" FROM "sequelize_meta" ORDER BY "name" ASC`);
  return (rows as Array<{ name: string }>).map((r) => r.name);
}

async function main() {
  const command = process.argv[2] ?? 'up';
  const sequelize = createSequelizeInstance();

  try {
    await sequelize.authenticate();
    await ensureMetaTable(sequelize);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.js') && !f.endsWith('.d.ts'))
      .sort();

    const applied = new Set(await getAppliedMigrations(sequelize));
    const queryInterface = sequelize.getQueryInterface();

    if (command === 'show') {
      for (const file of files) {
        console.log(`${applied.has(file) ? '[X]' : '[ ]'} ${file}`);
      }
      return;
    }

    if (command === 'down') {
      const lastApplied = Array.from(applied).sort().pop();
      if (!lastApplied) {
        console.log('No applied migrations to revert.');
        return;
      }
      const mod = (await import(path.join(migrationsDir, lastApplied))) as MigrationModule;
      await mod.down(queryInterface);
      await sequelize.query(`DELETE FROM "sequelize_meta" WHERE "name" = :name`, {
        replacements: { name: lastApplied },
      });
      console.log(`Reverted: ${lastApplied}`);
      return;
    }

    for (const file of files) {
      if (applied.has(file)) continue;
      const mod = (await import(path.join(migrationsDir, file))) as MigrationModule;
      await mod.up(queryInterface);
      await sequelize.query(`INSERT INTO "sequelize_meta" ("name") VALUES (:name)`, {
        replacements: { name: file },
      });
      console.log(`Applied: ${file}`);
    }
  } finally {
    await sequelize.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

