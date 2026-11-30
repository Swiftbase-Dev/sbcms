/**
 * SBCMS Declarative Database Schemas
 *
 * Built with Swiftbase Declarative Schema Builder API in swiftbase-admin-sdk.
 * These type-safe schemas replace raw SQL table definitions and power automatic,
 * zero-SQL non-destructive migrations.
 */

import {
  defineTable,
  varchar,
  text,
  integer,
  boolean,
  json,
} from "@swiftbaseio/admin-sdk";

// 1. CMS Settings: Global site identity, appearances, modules, and integrations
export const cmsSettingsTable = defineTable("cms_settings", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  siteTitle: varchar("siteTitle", { length: 255 }),
  siteDomain: varchar("siteDomain", { length: 255 }),
  isBlogEnabled: boolean("isBlogEnabled").default(false),
  isStoreEnabled: boolean("isStoreEnabled").default(false),
  stripePublishableKey: varchar("stripePublishableKey", { length: 255 }),
  stripeWebhookSecret: varchar("stripeWebhookSecret", { length: 255 }),
  postmarkApiToken: varchar("postmarkApiToken", { length: 255 }),
  postmarkFromEmail: varchar("postmarkFromEmail", { length: 255 }),
  postmarkNotifyOnOrder: boolean("postmarkNotifyOnOrder").default(true),
  postmarkNotifyStaffOnOrder: boolean("postmarkNotifyStaffOnOrder").default(true),
  adminNotificationEmails: text("adminNotificationEmails"),
  navbarLogo: varchar("navbarLogo", { length: 255 }),
  navbarLinks: json("navbarLinks"),
  footerText: varchar("footerText", { length: 255 }),
  footerLinks: json("footerLinks"),
  faviconUrl: varchar("faviconUrl", { length: 255 }),
  globalStyles: text("globalStyles"),
  navbarHtml: text("navbarHtml"),
  navbarCss: text("navbarCss"),
  navbarComponents: json("navbarComponents"),
  navbarStyles: json("navbarStyles"),
  footerHtml: text("footerHtml"),
  footerCss: text("footerCss"),
  footerComponents: json("footerComponents"),
  footerStyles: json("footerStyles"),
  areCommentsEnabledGlobally: boolean("areCommentsEnabledGlobally").default(true),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 2. CMS Pages: Page layouts, visual designer blocks, and SEO metadata
export const cmsPagesTable = defineTable("cms_pages", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  slug: varchar("slug", { length: 255 }),
  title: varchar("title", { length: 255 }),
  layoutHtml: text("layoutHtml"),
  layoutCss: text("layoutCss"),
  layoutComponents: json("layoutComponents"),
  layoutStyles: json("layoutStyles"),
  seoMetadata: json("seoMetadata"),
  isPublished: boolean("isPublished").default(false),
  hasUnpublishedChanges: boolean("hasUnpublishedChanges").default(false),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 3. CMS Posts: Blog articles, drafts, tags, and published copies
export const cmsPostsTable = defineTable("cms_posts", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  slug: varchar("slug", { length: 255 }),
  title: varchar("title", { length: 255 }),
  content: text("content"),
  excerpt: text("excerpt"),
  tags: text("tags"),
  featureImage: text("featureImage"),
  status: varchar("status", { length: 50 }),
  author: varchar("author", { length: 255 }),
  publishedTitle: varchar("publishedTitle", { length: 255 }),
  publishedContent: text("publishedContent"),
  publishedExcerpt: text("publishedExcerpt"),
  publishedTags: text("publishedTags"),
  publishedFeatureImage: text("publishedFeatureImage"),
  publishedAuthor: varchar("publishedAuthor", { length: 255 }),
  publishedSeoMetadata: json("publishedSeoMetadata"),
  areCommentsEnabled: boolean("areCommentsEnabled").default(true),
  seoMetadata: json("seoMetadata"),
  hasUnpublishedChanges: boolean("hasUnpublishedChanges").default(false),
  isPublished: boolean("isPublished").default(false),
  publishedAt: varchar("publishedAt", { length: 255 }),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 4. CMS Products: Store catalog, digital & physical items, and inventory management
export const cmsProductsTable = defineTable("cms_products", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  slug: varchar("slug", { length: 255 }),
  name: varchar("name", { length: 255 }),
  description: text("description"),
  priceCents: integer("priceCents"),
  currency: varchar("currency", { length: 10 }).default("usd"),
  fileUrl: varchar("fileUrl", { length: 255 }),
  imageUrl: varchar("imageUrl", { length: 255 }),
  stripePriceId: varchar("stripePriceId", { length: 255 }),
  stripeProductId: varchar("stripeProductId", { length: 255 }),
  images: json("images"),
  affiliateLinks: json("affiliateLinks"),
  category: varchar("category", { length: 255 }),
  sku: varchar("sku", { length: 255 }),
  inStock: boolean("inStock").default(true),
  stockQuantity: integer("stockQuantity"),
  limitPerOrder: integer("limitPerOrder"),
  customOrderFields: json("customOrderFields"),
  isPhysical: boolean("isPhysical").default(true),
  shippingDetails: json("shippingDetails"),
  addOnProductIds: json("addOnProductIds"),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 5. CMS Purchases: Order tracking, shipping fulfillment, and Stripe transactions
export const cmsPurchasesTable = defineTable("cms_purchases", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  productId: varchar("productId", { length: 255 }),
  stripeSessionId: varchar("stripeSessionId", { length: 255 }),
  customerEmail: varchar("customerEmail", { length: 255 }),
  customerName: varchar("customerName", { length: 255 }),
  amountTotalCents: integer("amountTotalCents"),
  status: varchar("status", { length: 50 }),
  fulfillmentStatus: varchar("fulfillmentStatus", { length: 50 }).default("unfulfilled"),
  trackingNumber: varchar("trackingNumber", { length: 255 }),
  carrier: varchar("carrier", { length: 100 }),
  trackingUrl: text("trackingUrl"),
  shippingAddress: json("shippingAddress"),
  items: json("items"),
  notes: text("notes"),
  shippedAt: varchar("shippedAt", { length: 255 }),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 6. CMS Analytics Events: First-party analytics tracking
export const cmsAnalyticsEventsTable = defineTable("cms_analytics_events", {
  id: varchar("id", { length: 255 }).primaryKey(),
  path: varchar("path", { length: 255 }),
  referrer: varchar("referrer", { length: 255 }),
  browser: varchar("browser", { length: 255 }),
  operatingSystem: varchar("operatingSystem", { length: 255 }),
  deviceType: varchar("deviceType", { length: 255 }),
  countryCode: varchar("countryCode", { length: 255 }),
  conversionName: varchar("conversionName", { length: 255 }),
  timestamp: varchar("timestamp", { length: 255 }),
  createdAt: varchar("createdAt", { length: 255 }),
});

// 7. CMS Comments: Reader comments, spam filtering, and moderation
export const cmsCommentsTable = defineTable("cms_comments", {
  id: varchar("id", { length: 255 }).primaryKey(),
  projectId: varchar("projectId", { length: 255 }),
  postSlug: varchar("postSlug", { length: 255 }),
  authorName: varchar("authorName", { length: 255 }),
  authorEmail: varchar("authorEmail", { length: 255 }),
  content: text("content"),
  status: varchar("status", { length: 50 }).default("approved"),
  ipAddress: varchar("ipAddress", { length: 100 }),
  userAgent: varchar("userAgent", { length: 255 }),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 8. CMS Extensions: Module registry, capabilities, and permission grants
export const cmsExtensionsTable = defineTable("cms_extensions", {
  id: varchar("id", { length: 255 }).primaryKey(),
  name: varchar("name", { length: 255 }),
  version: varchar("version", { length: 50 }),
  description: text("description"),
  author: varchar("author", { length: 255 }),
  gitUrl: varchar("gitUrl", { length: 500 }),
  commitHash: varchar("commitHash", { length: 100 }),
  enabled: boolean("enabled").default(true),
  permissions: json("permissions"),
  manifest: json("manifest"),
  settings: json("settings"),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

// 9. CMS Extension Data: Isolated key-value / document collection storage for extensions
export const cmsExtensionDataTable = defineTable("cms_extension_data", {
  id: varchar("id", { length: 255 }).primaryKey(),
  extensionId: varchar("extensionId", { length: 255 }),
  collection: varchar("collection", { length: 255 }),
  key: varchar("key", { length: 255 }),
  data: json("data"),
  createdAt: varchar("createdAt", { length: 255 }),
  updatedAt: varchar("updatedAt", { length: 255 }),
});

export const cmsTables = [
  cmsSettingsTable,
  cmsPagesTable,
  cmsPostsTable,
  cmsProductsTable,
  cmsPurchasesTable,
  cmsAnalyticsEventsTable,
  cmsCommentsTable,
  cmsExtensionsTable,
  cmsExtensionDataTable,
];
