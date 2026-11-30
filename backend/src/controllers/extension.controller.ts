import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import path from "path";
import { db } from "@swiftbaseio/admin-sdk";
import type { CMSExtension } from "swiftbase-cms-shared";
import {
  fetchGitManifest,
  installExtensionBundle,
  deleteExtensionBundle,
} from "./extension.engine.js";
import { sendPostmarkEmail } from "./email.helper.js";
import { getStorage } from "../storage.helper.js";


function getDb() {
  const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
  return db(dbName);
}

function parseJsonField(val: any, fallback: any = null) {
  if (!val) return fallback;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function normalizeExtension(row: any): CMSExtension {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    description: row.description || "",
    author: row.author || "",
    gitUrl: row.gitUrl || "",
    commitHash: row.commitHash,
    enabled: Boolean(row.enabled),
    permissions: parseJsonField(row.permissions, []),
    manifest: parseJsonField(row.manifest, {}),
    settings: parseJsonField(row.settings, {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function registerExtensionRoutes(app: FastifyInstance) {
  // 1. Inspect a Git repository before installing to display details and permissions
  app.post("/extensions/inspect", async (
    request: FastifyRequest<{ Body: { gitUrl: string; ref?: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { gitUrl, ref } = request.body || {};
      if (!gitUrl || typeof gitUrl !== "string") {
        return reply.status(400).send({ message: "gitUrl is required" });
      }

      const inspected = await fetchGitManifest(gitUrl, ref || "main");
      return reply.send(inspected);
    } catch (err: any) {
      request.log.error(err, `Failed to inspect extension: ${err.message}`);
      return reply.status(400).send({ message: err.message || "Failed to inspect extension manifest" });
    }
  });

  // 2. Install extension with user consent to permissions
  app.post("/extensions/install", async (
    request: FastifyRequest<{ Body: { gitUrl: string; ref?: string; consentGiven: boolean } }>,
    reply: FastifyReply
  ) => {
    try {
      const { gitUrl, ref, consentGiven } = request.body || {};
      if (!gitUrl || typeof gitUrl !== "string") {
        return reply.status(400).send({ message: "gitUrl is required" });
      }
      if (!consentGiven) {
        return reply.status(400).send({ message: "Explicit user consent to permissions is required to install this extension" });
      }

      const { manifest, files } = await fetchGitManifest(gitUrl, ref || "main");
      
      // Store extension bundle in Object Storage
      await installExtensionBundle(manifest, files);

      const database = getDb();
      const existingRes = await database("cms_extensions").where({ id: manifest.id }).execute();
      const existing = existingRes.data && existingRes.data.length > 0 ? existingRes.data[0] : null;

      const now = new Date().toISOString();
      const extRecord = {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        author: manifest.author,
        gitUrl: gitUrl.trim(),
        enabled: true,
        permissions: JSON.stringify(manifest.permissions),
        manifest: JSON.stringify(manifest),
        settings: existing ? existing.settings : JSON.stringify({}),
        updatedAt: now,
      };

      if (existing) {
        await database("cms_extensions").where({ id: manifest.id }).update(extRecord).execute();
      } else {
        await database("cms_extensions").insert({
          ...extRecord,
          createdAt: now,
        }).execute();
      }

      return reply.send({
        success: true,
        extension: {
          ...extRecord,
          enabled: true,
          permissions: manifest.permissions,
          manifest,
          settings: parseJsonField(extRecord.settings, {}),
        },
      });
    } catch (err: any) {
      request.log.error(err, `Extension installation failed: ${err.message}`);
      return reply.status(500).send({ message: err.message || "Failed to install extension" });
    }
  });

  // 3. List installed extensions
  app.get("/extensions", async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const database = getDb();
      const res = await database("cms_extensions").execute();
      const rows = res.data || [];
      const extensions = rows.map(normalizeExtension);
      return reply.send(extensions);
    } catch (err: any) {
      request.log.error(err, "Failed to list extensions");
      return reply.status(500).send({ message: err.message || "Failed to list extensions" });
    }
  });

  // 4. Update extension status (enable/disable) or settings
  app.patch("/extensions/:id", async (
    request: FastifyRequest<{ Params: { id: string }; Body: { enabled?: boolean; settings?: Record<string, any> } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id } = request.params;
      const { enabled, settings } = request.body || {};
      const database = getDb();

      const existingRes = await database("cms_extensions").where({ id }).execute();
      if (!existingRes.data || existingRes.data.length === 0) {
        return reply.status(404).send({ message: "Extension not found" });
      }

      const updates: any = { updatedAt: new Date().toISOString() };
      if (typeof enabled === "boolean") {
        updates.enabled = enabled;
      }
      if (settings !== undefined) {
        updates.settings = JSON.stringify(settings);
      }

      await database("cms_extensions").where({ id }).update(updates).execute();

      const updatedRes = await database("cms_extensions").where({ id }).execute();
      return reply.send(normalizeExtension(updatedRes.data[0]));
    } catch (err: any) {
      request.log.error(err, `Failed to update extension ${request.params.id}`);
      return reply.status(500).send({ message: err.message || "Failed to update extension" });
    }
  });

  // 5. Uninstall extension
  app.delete("/extensions/:id", async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id } = request.params;
      const database = getDb();

      // Clean up files from storage bucket
      await deleteExtensionBundle(id);

      // Remove from database
      await database("cms_extensions").where({ id }).delete().execute();

      return reply.send({ success: true, id });
    } catch (err: any) {
      request.log.error(err, `Failed to uninstall extension ${request.params.id}`);
      return reply.status(500).send({ message: err.message || "Failed to uninstall extension" });
    }
  });

  // 6. Serve extension static assets (scripts, styles, icons) exclusively from Object Storage
  app.get("/extensions/:id/assets/*", async (
    request: FastifyRequest<{ Params: { id: string; "*": string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id } = request.params;
      const assetPath = (request.params as any)["*"];
      if (!assetPath) {
        return reply.status(404).send({ message: "Asset path is required" });
      }

      // Fetch exclusively from Object Storage
      const storage = await getStorage();

      const storageKey = `extensions/${id}/${assetPath}`;
      const obj = await storage.getObject(storageKey);
      const buffer = await obj.arrayBuffer();

      const ext = path.extname(assetPath).toLowerCase();
      const contentType =
        ext === ".js" ? "application/javascript" :
        ext === ".css" ? "text/css" :
        ext === ".json" ? "application/json" :
        ext === ".svg" ? "image/svg+xml" :
        ext === ".epub" ? "application/epub+zip" :
        ext === ".pdf" ? "application/pdf" :
        ext === ".mobi" ? "application/x-mobipocket-ebook" :
        ext === ".azw3" ? "application/vnd.amazon.ebook" :
        obj.headers.get("Content-Type") || "application/octet-stream";

      reply.header("Content-Type", contentType);
      reply.header("Cache-Control", "no-cache");
      const dl = (request.query as any)?.dl;
      if (dl || ext === ".epub" || ext === ".pdf" || ext === ".mobi" || ext === ".azw3") {
        const downloadFilename = path.basename(assetPath);
        reply.header("Content-Disposition", `attachment; filename="${downloadFilename}"`);
      }
      return reply.send(Buffer.from(buffer));
    } catch (err: any) {
      request.log.warn(`Extension asset not found (${request.params.id}): ${err.message}`);
      return reply.status(404).send({ message: "Asset not found" });
    }
  });

  // 6b. Upload extension binary file to Object Storage (Permission: storage:upload)
  app.post("/extensions/:id/storage/upload", async (
    request: FastifyRequest<{
      Params: { id: string };
      Body: {
        fileName: string;
        contentType?: string;
        base64: string;
        subPath?: string;
      };
    }>,
    reply: FastifyReply
  ) => {
    try {
      const { id } = request.params;
      const { fileName, contentType, base64, subPath } = request.body || {};

      if (!fileName || !base64) {
        return reply.status(400).send({ message: "fileName and base64 content are required" });
      }

      const database = getDb();
      const extRes = await database("cms_extensions").where({ id }).execute();
      if (!extRes.data || extRes.data.length === 0) {
        return reply.status(404).send({ message: "Extension not found" });
      }

      const ext = normalizeExtension(extRes.data[0]);
      if (!ext.enabled) {
        return reply.status(403).send({ message: "Extension is disabled" });
      }

      const permissions = ext.permissions || [];
      if (!permissions.includes("storage:upload")) {
        return reply.status(403).send({
          message: "Extension does not have the 'storage:upload' permission declared in its manifest.",
        });
      }

      const safeFileName = fileName.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      const cleanSubPath = (subPath || "").replace(/[^a-zA-Z0-9.\-_/]/g, "").replace(/^\/+|\/+$/g, "");
      const relativeAssetPath = cleanSubPath ? `files/${cleanSubPath}/${safeFileName}` : `files/${safeFileName}`;
      const targetStorageKey = `extensions/${id}/${relativeAssetPath}`;

      const storage = await getStorage();

      const buffer = Buffer.from(base64, "base64");
      const detectedExt = path.extname(safeFileName).toLowerCase();
      const mime = contentType || (
        detectedExt === ".epub" ? "application/epub+zip" :
        detectedExt === ".pdf" ? "application/pdf" :
        detectedExt === ".mobi" ? "application/x-mobipocket-ebook" :
        detectedExt === ".azw3" ? "application/vnd.amazon.ebook" :
        "application/octet-stream"
      );

      await storage.putObject(targetStorageKey, buffer, { contentType: mime });

      const fileUrl = `/api/extensions/${id}/assets/${relativeAssetPath}`;
      return reply.send({
        success: true,
        fileName: safeFileName,
        fileSizeBytes: buffer.length,
        fileUrl,
      });
    } catch (err: any) {
      request.log.error(err, `Failed to upload extension file: ${err.message}`);
      return reply.status(500).send({ message: err.message || "Failed to upload file" });
    }
  });

  // 7. Generic Extension Key-Value / Document Store API
  app.get("/extensions/:id/data/:collection", async (
    request: FastifyRequest<{ Params: { id: string; collection: string }; Querystring: { key?: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id, collection } = request.params;
      const { key } = (request.query as any) || {};
      const database = getDb();

      let query = database("cms_extension_data").where({ extensionId: id, collection });
      if (key) {
        query = query.where({ key });
      }
      const res = await query.execute();
      const records = (res.data || []).map((r: any) => ({
        id: r.id,
        key: r.key,
        data: parseJsonField(r.data, {}),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));

      return reply.send(key ? (records[0] || null) : records);
    } catch (err: any) {
      return reply.status(500).send({ message: err.message });
    }
  });

  app.post("/extensions/:id/data/:collection", async (
    request: FastifyRequest<{ Params: { id: string; collection: string }; Body: { key: string; data: any } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id, collection } = request.params;
      const { key, data } = request.body || {};
      if (!key) return reply.status(400).send({ message: "key is required" });

      const database = getDb();
      const now = new Date().toISOString();
      const existing = await database("cms_extension_data").where({ extensionId: id, collection, key }).execute();

      if (existing.data && existing.data.length > 0) {
        await database("cms_extension_data").where({ id: existing.data[0].id }).update({
          data: JSON.stringify(data),
          updatedAt: now,
        }).execute();
      } else {
        const recordId = `ext_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await database("cms_extension_data").insert({
          id: recordId,
          extensionId: id,
          collection,
          key,
          data: JSON.stringify(data),
          createdAt: now,
          updatedAt: now,
        }).execute();
      }

      return reply.send({ success: true, key, data });
    } catch (err: any) {
      return reply.status(500).send({ message: err.message });
    }
  });

  app.delete("/extensions/:id/data/:collection", async (
    request: FastifyRequest<{ Params: { id: string; collection: string }; Querystring: { key: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { id, collection } = request.params;
      const { key } = (request.query as any) || {};
      if (!key) return reply.status(400).send({ message: "key is required" });

      const database = getDb();
      await database("cms_extension_data").where({ extensionId: id, collection, key }).delete().execute();
      return reply.send({ success: true });
    } catch (err: any) {
      return reply.status(500).send({ message: err.message });
    }
  });

  // 8. Extension Transactional Email Dispatch Endpoint (Permission: email:send)
  app.post("/extensions/:id/email", async (
    request: FastifyRequest<{
      Params: { id: string };
      Body: {
        to: string;
        subject: string;
        htmlBody: string;
        textBody?: string;
        replyTo?: string;
      };
    }>,
    reply: FastifyReply
  ) => {
    try {
      const { id } = request.params;
      const { to, subject, htmlBody, textBody, replyTo } = request.body || {};

      if (!to || !subject || !htmlBody) {
        return reply.status(400).send({ message: "to, subject, and htmlBody are required" });
      }

      const database = getDb();
      const extRes = await database("cms_extensions").where({ id }).execute();
      if (!extRes.data || extRes.data.length === 0) {
        return reply.status(404).send({ message: "Extension not found" });
      }

      const ext = normalizeExtension(extRes.data[0]);
      if (!ext.enabled) {
        return reply.status(403).send({ message: "Extension is disabled" });
      }

      const permissions = ext.permissions || [];
      if (!permissions.includes("email:send")) {
        return reply.status(403).send({
          message: `Extension does not have the 'email:send' permission declared in its manifest.`,
        });
      }

      // Fetch CMS settings to retrieve Postmark configuration
      const settingsRes = await database("cms_settings").execute();
      const rawSettings = settingsRes.data && settingsRes.data[0] ? settingsRes.data[0] : {};
      const apiToken = rawSettings.postmarkApiToken ?? rawSettings.postmarkapitoken;
      const fromEmail = rawSettings.postmarkFromEmail ?? rawSettings.postmarkfromemail;

      if (!apiToken || !fromEmail) {
        request.log.warn(`Postmark email not configured in CMS settings. Email to ${to} skipped.`);
        return reply.status(200).send({
          success: false,
          warning: "Postmark email settings (postmarkApiToken, postmarkFromEmail) are not configured in CMS Settings.",
        });
      }

      const result = await sendPostmarkEmail({
        apiToken,
        from: fromEmail,
        to,
        subject,
        htmlBody,
        textBody,
        replyTo,
      });

      if (!result.success) {
        request.log.error(`Extension (${id}) email dispatch failed: ${result.error}`);
        return reply.status(502).send({ message: result.error || "Email delivery failed" });
      }

      request.log.info(`Extension (${id}) email sent successfully to ${to} (MessageID: ${result.messageId})`);
      return reply.send({ success: true, messageId: result.messageId });
    } catch (err: any) {
      request.log.error(err, `Failed to dispatch extension email: ${err.message}`);
      return reply.status(500).send({ message: err.message });
    }
  });
}

