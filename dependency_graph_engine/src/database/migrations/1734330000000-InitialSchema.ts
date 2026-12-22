import type { QueryInterface } from 'sequelize';

export async function up(queryInterface: QueryInterface): Promise<void> {
  const sql = (query: string) => queryInterface.sequelize.query(query);
  await sql(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);

    await sql(`
      CREATE TABLE IF NOT EXISTS "services" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying(120) NOT NULL,
        "type" character varying(32) NOT NULL DEFAULT 'SERVICE',
        "status" character varying(32) NOT NULL DEFAULT 'HEALTHY',
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_services_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_services_name" UNIQUE ("name")
      )
    `);

    await sql(`
      CREATE TABLE IF NOT EXISTS "dependencies" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "source_service_id" uuid NOT NULL,
        "target_service_id" uuid NOT NULL,
        "dependency_type" character varying(16) NOT NULL DEFAULT 'HARD',
        "redundancy_group" character varying(64),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_dependencies_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_dependencies_source_target" UNIQUE ("source_service_id", "target_service_id"),
        CONSTRAINT "CHK_dependencies_no_self_loop" CHECK ("source_service_id" <> "target_service_id"),
        CONSTRAINT "FK_dependencies_source" FOREIGN KEY ("source_service_id") REFERENCES "services"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_dependencies_target" FOREIGN KEY ("target_service_id") REFERENCES "services"("id") ON DELETE CASCADE
      )
    `);

    await sql(`
      CREATE TABLE IF NOT EXISTS "service_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "service_id" uuid NOT NULL,
        "event_type" character varying(32) NOT NULL,
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_service_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_service_events_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE
      )
    `);

    await sql(`
      CREATE INDEX IF NOT EXISTS "IDX_service_events_service_created"
      ON "service_events" ("service_id", "created_at" DESC)
    `);

    await sql(`
      CREATE TABLE IF NOT EXISTS "graph_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "version" integer NOT NULL,
        "reason" character varying(160) NOT NULL DEFAULT 'mutation',
        "changed_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_graph_versions_id" PRIMARY KEY ("id")
      )
    `);

    await sql(`
      CREATE INDEX IF NOT EXISTS "IDX_graph_versions_version"
      ON "graph_versions" ("version" DESC)
    `);
  }

export async function down(queryInterface: QueryInterface): Promise<void> {
  const sql = (query: string) => queryInterface.sequelize.query(query);
  await sql(`DROP INDEX IF EXISTS "IDX_graph_versions_version"`);
  await sql(`DROP TABLE IF EXISTS "graph_versions"`);
  await sql(`DROP INDEX IF EXISTS "IDX_service_events_service_created"`);
  await sql(`DROP TABLE IF EXISTS "service_events"`);
  await sql(`DROP TABLE IF EXISTS "dependencies"`);
  await sql(`DROP TABLE IF EXISTS "services"`);
}

