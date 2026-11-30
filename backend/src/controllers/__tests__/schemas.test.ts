import { describe, it, expect } from "vitest";
import {
  cmsTables,
  cmsSettingsTable,
  cmsPagesTable,
  cmsPostsTable,
  cmsProductsTable,
  cmsPurchasesTable,
  cmsAnalyticsEventsTable,
  cmsCommentsTable,
  cmsExtensionsTable,
  cmsExtensionDataTable,
} from "../../db/schemas.js";

describe("SBCMS Declarative Schemas & Migrations", () => {
  it("should define all 9 core CMS tables", () => {
    expect(cmsTables).toHaveLength(9);
    const tableNames = cmsTables.map((t) => t.tableName);
    expect(tableNames).toEqual([
      "cms_settings",
      "cms_pages",
      "cms_posts",
      "cms_products",
      "cms_purchases",
      "cms_analytics_events",
      "cms_comments",
      "cms_extensions",
      "cms_extension_data",
    ]);
  });

  it("should generate valid CREATE TABLE SQL for cms_settings with SQLite-compatible affinities", () => {
    const sql = cmsSettingsTable.toCreateSQL();
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "cms_settings"');
    expect(sql).toContain('"id" TEXT PRIMARY KEY');
    expect(sql).toContain('"projectId" TEXT');
    expect(sql).toContain('"siteTitle" TEXT');
    expect(sql).toContain('"siteDomain" TEXT');
    expect(sql).toContain('"navbarLinks" TEXT');
    expect(sql).toContain('"isBlogEnabled" INTEGER DEFAULT 0');
  });

  it("should generate valid CREATE TABLE SQL for cms_posts with drafts and published copies", () => {
    const sql = cmsPostsTable.toCreateSQL();
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "cms_posts"');
    expect(sql).toContain('"tags" TEXT');
    expect(sql).toContain('"publishedTitle" TEXT');
    expect(sql).toContain('"publishedContent" TEXT');
    expect(sql).toContain('"hasUnpublishedChanges" INTEGER DEFAULT 0');
    expect(sql).toContain('"areCommentsEnabled" INTEGER DEFAULT 1');
  });

  it("should generate valid CREATE TABLE SQL for cms_products with inventory and physical details", () => {
    const sql = cmsProductsTable.toCreateSQL();
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "cms_products"');
    expect(sql).toContain('"stockQuantity" INTEGER');
    expect(sql).toContain('"inStock" INTEGER DEFAULT 1');
    expect(sql).toContain('"isPhysical" INTEGER DEFAULT 1');
    expect(sql).toContain('"shippingDetails" TEXT');
    expect(sql).toContain('"priceCents" INTEGER');
  });

  it("should generate valid CREATE TABLE SQL for cms_purchases with fulfillment and carrier tracking", () => {
    const sql = cmsPurchasesTable.toCreateSQL();
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "cms_purchases"');
    expect(sql).toContain('"amountTotalCents" INTEGER');
    expect(sql).toContain('"fulfillmentStatus" TEXT DEFAULT \'unfulfilled\'');
    expect(sql).toContain('"trackingNumber" TEXT');
    expect(sql).toContain('"carrier" TEXT');
    expect(sql).toContain('"shippingAddress" TEXT');
  });

  it("should generate valid CREATE TABLE SQL for extensions and analytics", () => {
    const extSql = cmsExtensionsTable.toCreateSQL();
    expect(extSql).toContain('CREATE TABLE IF NOT EXISTS "cms_extensions"');
    expect(extSql).toContain('"permissions" TEXT');
    expect(extSql).toContain('"manifest" TEXT');

    const extDataSql = cmsExtensionDataTable.toCreateSQL();
    expect(extDataSql).toContain('CREATE TABLE IF NOT EXISTS "cms_extension_data"');
    expect(extDataSql).toContain('"extensionId" TEXT');

    const analyticsSql = cmsAnalyticsEventsTable.toCreateSQL();
    expect(analyticsSql).toContain('CREATE TABLE IF NOT EXISTS "cms_analytics_events"');
    expect(analyticsSql).toContain('"path" TEXT');

    const commentsSql = cmsCommentsTable.toCreateSQL();
    expect(commentsSql).toContain('CREATE TABLE IF NOT EXISTS "cms_comments"');
    expect(commentsSql).toContain('"postSlug" TEXT');
  });
});
