import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBillingTables1700000000001 implements MigrationInterface {
  name = 'AddBillingTables1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum types for invoice and subscription status
    await queryRunner.query(`
      CREATE TYPE "public"."invoices_status_enum" AS ENUM('draft', 'pending', 'paid', 'failed', 'cancelled')
    `);
    await queryRunner.query(`
      CREATE TYPE "public"."subscriptions_status_enum" AS ENUM('active', 'past_due', 'cancelled', 'incomplete')
    `);

    // Create invoices table
    await queryRunner.query(`
      CREATE TABLE "invoices" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "stripe_invoice_id" character varying,
        "amount_cents" integer NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'usd',
        "status" "public"."invoices_status_enum" NOT NULL DEFAULT 'draft',
        "description" text,
        "customer_email" character varying,
        "paid_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_invoices" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_invoices_tenantId" ON "invoices" ("tenantId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_invoices_stripe_invoice_id" ON "invoices" ("stripe_invoice_id") WHERE "stripe_invoice_id" IS NOT NULL
    `);

    // Create subscriptions table
    await queryRunner.query(`
      CREATE TABLE "subscriptions" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "stripe_subscription_id" character varying,
        "stripe_customer_id" character varying,
        "plan_id" character varying NOT NULL,
        "status" "public"."subscriptions_status_enum" NOT NULL DEFAULT 'incomplete',
        "current_period_start" TIMESTAMP WITH TIME ZONE,
        "current_period_end" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscriptions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_tenantId" ON "subscriptions" ("tenantId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_subscriptions_stripe_subscription_id" ON "subscriptions" ("stripe_subscription_id") WHERE "stripe_subscription_id" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_subscriptions_stripe_subscription_id"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_subscriptions_tenantId"`);
    await queryRunner.query(`DROP TABLE "subscriptions"`);
    await queryRunner.query(`DROP TYPE "public"."subscriptions_status_enum"`);
    await queryRunner.query(
      `DROP INDEX "IDX_invoices_stripe_invoice_id"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_invoices_tenantId"`);
    await queryRunner.query(`DROP TABLE "invoices"`);
    await queryRunner.query(`DROP TYPE "public"."invoices_status_enum"`);
  }
}
