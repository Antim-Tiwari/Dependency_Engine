import type { QueryInterface } from 'sequelize';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const sql = (query: string) => queryInterface.sequelize.query(query);
  await sql(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" character varying(255) NOT NULL,
        "password_hash" character varying(255) NOT NULL,
        "name" character varying(120),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email")
      )
    `);

  await sql(`
      CREATE TABLE IF NOT EXISTS "projects" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "owner_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_projects_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_projects_owner_name" UNIQUE ("owner_id", "name"),
        CONSTRAINT "FK_projects_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

  await sql(`
      ALTER TABLE "services"
      ADD COLUMN IF NOT EXISTS "project_id" uuid
    `);

  await sql(`
      ALTER TABLE "graph_versions"
      ADD COLUMN IF NOT EXISTS "project_id" uuid
    `);

    // Backfill any pre-existing single-tenant rows into a fallback project
  await sql(`
      DO $$
      DECLARE
        legacy_user_id uuid;
        legacy_project_id uuid;
      BEGIN
        IF EXISTS (SELECT 1 FROM "services" WHERE "project_id" IS NULL)
           OR EXISTS (SELECT 1 FROM "graph_versions" WHERE "project_id" IS NULL) THEN
          INSERT INTO "users" ("email", "password_hash", "name")
          VALUES ('legacy@local', 'disabled-legacy-account', 'Legacy Owner')
          ON CONFLICT ("email") DO UPDATE SET "email" = EXCLUDED."email"
          RETURNING "id" INTO legacy_user_id;

          INSERT INTO "projects" ("owner_id", "name", "description")
          VALUES (legacy_user_id, 'Default Project', 'Migrated from single-tenant schema')
          ON CONFLICT ("owner_id", "name") DO UPDATE SET "name" = EXCLUDED."name"
          RETURNING "id" INTO legacy_project_id;

          UPDATE "services" SET "project_id" = legacy_project_id WHERE "project_id" IS NULL;
          UPDATE "graph_versions" SET "project_id" = legacy_project_id WHERE "project_id" IS NULL;
        END IF;
      END $$;
    `);

  await sql(`
      ALTER TABLE "services"
      ALTER COLUMN "project_id" SET NOT NULL
    `);

  await sql(`
      ALTER TABLE "graph_versions"
      ALTER COLUMN "project_id" SET NOT NULL
    `);

  await sql(`
      ALTER TABLE "services"
      ADD CONSTRAINT "FK_services_project"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE
    `);

  await sql(`
      ALTER TABLE "graph_versions"
      ADD CONSTRAINT "FK_graph_versions_project"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE
    `);

  await sql(`
      ALTER TABLE "services"
      DROP CONSTRAINT IF EXISTS "UQ_services_name"
    `);

  await sql(`
      ALTER TABLE "services"
      ADD CONSTRAINT "UQ_services_project_name" UNIQUE ("project_id", "name")
    `);

  await sql(`
      DROP INDEX IF EXISTS "IDX_graph_versions_version"
    `);

  await sql(`
      CREATE INDEX IF NOT EXISTS "IDX_graph_versions_project_version"
      ON "graph_versions" ("project_id", "version" DESC)
    `);
  }

export async function down(queryInterface: QueryInterface): Promise<void> {
  const sql = (query: string) => queryInterface.sequelize.query(query);
  await sql(`DROP INDEX IF EXISTS "IDX_graph_versions_project_version"`);
  await sql(`
    CREATE INDEX IF NOT EXISTS "IDX_graph_versions_version"
    ON "graph_versions" ("version" DESC)
  `);

  await sql(`ALTER TABLE "services" DROP CONSTRAINT IF EXISTS "UQ_services_project_name"`);
  await sql(`ALTER TABLE "services" ADD CONSTRAINT "UQ_services_name" UNIQUE ("name")`);

  await sql(`ALTER TABLE "graph_versions" DROP CONSTRAINT IF EXISTS "FK_graph_versions_project"`);
  await sql(`ALTER TABLE "services" DROP CONSTRAINT IF EXISTS "FK_services_project"`);

  await sql(`ALTER TABLE "graph_versions" DROP COLUMN IF EXISTS "project_id"`);
  await sql(`ALTER TABLE "services" DROP COLUMN IF EXISTS "project_id"`);

  await sql(`DROP TABLE IF EXISTS "projects"`);
  await sql(`DROP TABLE IF EXISTS "users"`);
}

