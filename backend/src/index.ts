import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import fastifyStatic from "@fastify/static";
import path from "path";
import { fileURLToPath } from "url";
import { initializeSdk, login, db, Storage } from "@swiftbaseio/admin-sdk";

import { registerPageRoutes } from "./controllers/page.controller.js";
import { registerBlogRoutes, rebuildBlogSite } from "./controllers/blog.controller.js";
import { registerStoreRoutes, rebuildStoreSite, renderCheckoutSuccessHtml } from "./controllers/store.controller.js";
import { registerAnalyticsRoutes } from "./controllers/analytics.controller.js";
import { registerAIRoutes } from "./controllers/ai.controller.js";
import { registerAssetRoutes } from "./controllers/assets.controller.js";
import { registerSearchRoutes } from "./controllers/search.controller.js";
import { registerCommentRoutes } from "./controllers/comments.controller.js";
import { registerExtensionRoutes } from "./controllers/extension.controller.js";
import { cmsTables } from "./db/schemas.js";
import { getStorage } from "./storage.helper.js";
import { Jimp } from "jimp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = Fastify({ logger: true, bodyLimit: 52428800 });

async function start() {
  // 1. Initialize Swiftbase Admin SDK
  const cleanEnvVar = (val?: string) => (val || "").replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1").trim();
  const projectId = cleanEnvVar(process.env.SWIFTBASE_PROJECT_ID);
  if (!projectId) {
    console.error("CRITICAL CONFIGURATION ERROR: SWIFTBASE_PROJECT_ID environment variable is required to start SBCMS.");
    process.exit(1);
  }
  const baseUrl = cleanEnvVar(process.env.SWIFTBASE_BASE_URL) || "https://api.swiftbase.io";
  const serviceId = cleanEnvVar(process.env.SWIFTBASE_SERVICE_ID);
  const serviceKey = cleanEnvVar(process.env.SWIFTBASE_SERVICE_KEY);

  if (serviceId && serviceKey) {
    initializeSdk(projectId, {
      baseUrl,
      serviceId,
      serviceKey,
    });
    // Log in the service client
    try {
      await login(serviceId, serviceKey);
      app.log.info("Swiftbase SDK successfully logged in as Service");

      // Auto-initialize databases and tables using declarative zero-SQL migrations
      const dbName = cleanEnvVar(process.env.SWIFTBASE_DATABASE_NAME) || "cms";
      app.log.info("Running declarative zero-SQL migrations for database " + dbName + "...");

      const database = db(dbName);
      if (typeof database.migrate === "function") {
        let retries = 3;
        while (retries > 0) {
          try {
            await database.migrate("cms_initial_v1", cmsTables);
            app.log.info("Database schemas and migrations successfully applied.");
            break;
          } catch (migErr: any) {
            retries--;
            if (retries === 0) throw migErr;
            app.log.warn("Database migration failed (" + migErr.message + "). Retrying in 5 seconds... (" + retries + " retries left)");
            await new Promise((resolve) => setTimeout(resolve, 5000));
          }
        }
        await rebuildBlogSite().catch((err: any) => {
          app.log.error(err, "Failed to rebuild blog site on startup");
        });
      } else {
        app.log.warn("Database migrate() helper not available on SDK.");
      }
    } catch (err: any) {
      app.log.error(err, "Swiftbase SDK Service Login or Database Init failed");
    }
  } else {
    app.log.warn("Missing SWIFTBASE_SERVICE_ID or SWIFTBASE_SERVICE_KEY. Running in unauthenticated fallback mode.");
    initializeSdk(projectId, { baseUrl });
  }

  // 2. Register Middleware Plugins
  await app.register(cors, {
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  });
  await app.register(cookie, { secret: process.env.COOKIE_SECRET || "cms-cookie-secret" });
  await app.register(formbody);

  // Allow empty or blank JSON bodies gracefully without failing with FST_ERR_CTP_EMPTY_JSON_BODY
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body: string, defaultDone) => {
    if (!body || body.trim() === "") {
      defaultDone(null, {});
      return;
    }
    try {
      defaultDone(null, JSON.parse(body));
    } catch (err: any) {
      defaultDone(err, undefined);
    }
  });

  // 3. Register Static Frontend Admin portal
  const frontendDist = path.join(__dirname, "../../frontend/dist");
  await app.register(fastifyStatic, {
    root: frontendDist,
    prefix: "/admin",
    wildcard: true,
  });

  // Helper function to serve public pages
  async function servePage(request: any, reply: any, slug: string) {
    try {
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      
      const res = await database("cms_pages").where("slug", slug).execute();
      const page = res.data[0];
      
      if (!page || !page.isPublished) {
        if (slug === "home") {
          reply.header("Content-Type", "text/html");
          return reply.send(getPlaceholderHtml());
        } else {
          return reply.code(404).send("Page Not Found");
        }
      }
      
      // Fetch the compiled page directly from the storage bucket!
      const storage = await getStorage();
      const targetKey = slug === "home" ? "index.html" : `${slug}/index.html`;
      
      try {
        const compiledHtml = await storage.getObjectAsText(targetKey);
        reply.header("Content-Type", "text/html");
        return reply.send(compiledHtml);
      } catch (s3Err: any) {
        request.log.error(s3Err, `Failed to fetch page from storage for key ${targetKey}`);
        return reply.code(404).send("Page content not found in storage");
      }
    } catch (err: any) {
      request.log.error(err);
      return reply.code(500).send("Internal Server Error");
    }
  }

  function getPlaceholderHtml(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to SBCMS</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800;900&display=swap" rel="stylesheet">
  <style>
    body {
      font-family: 'Outfit', sans-serif;
    }
  </style>
</head>
<body class="bg-slate-950 text-white flex items-center justify-center min-h-screen overflow-hidden relative">
  <!-- Background Glows -->
  <div class="absolute w-[500px] h-[500px] rounded-full bg-violet-600/10 blur-[120px] top-[-10%] left-[-10%]"></div>
  <div class="absolute w-[600px] h-[600px] rounded-full bg-blue-600/10 blur-[150px] bottom-[-20%] right-[-10%]"></div>

  <div class="max-w-2xl px-6 text-center z-10">
    <div class="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-tr from-violet-600 to-blue-500 shadow-lg shadow-violet-500/20 mb-8">
      <svg class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path>
      </svg>
    </div>
    
    <h1 class="text-5xl md:text-6xl font-black tracking-tight mb-6 bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
      Your Website is Ready
    </h1>
    
    <p class="text-lg md:text-xl text-slate-400 font-light mb-10 max-w-lg mx-auto leading-relaxed">
      SBCMS has been successfully initialized. Log in to the admin panel to build and publish your home page.
    </p>

    <div class="flex flex-col sm:flex-row gap-4 justify-center items-center">
      <a href="/admin" class="px-8 py-4 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 text-white font-bold text-sm tracking-wide shadow-lg shadow-violet-500/20 hover:shadow-violet-500/30 hover:scale-[1.02] active:scale-[0.98] transition-all">
        Go to Admin Portal
      </a>
    </div>
  </div>
</body>
</html>`;
  }

  // Public visitor page routes
  app.get("/favicon.ico", async (request, reply) => {
    try {
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      const res = await database("cms_settings").execute();
      const rawSettings = res.data[0];
      if (rawSettings && (rawSettings.faviconUrl || rawSettings.faviconurl)) {
        return reply.redirect(rawSettings.faviconUrl || rawSettings.faviconurl);
      }
    } catch (err) {
      // ignore
    }
    return reply.code(404).send("Not Found");
  });

  app.get("/", async (request, reply) => {
    return servePage(request, reply, "home");
  });

  const resizedAssetCache = new Map<string, { buffer: Buffer; contentType: string }>();

  app.get("/assets/:key", async (request: any, reply) => {
    try {
      const { key } = request.params;
      const { w, h, thumb } = request.query || {};

      let targetWidth = w ? parseInt(w, 10) : undefined;
      let targetHeight = h ? parseInt(h, 10) : undefined;
      if (thumb) {
        targetWidth = targetWidth || 256;
        targetHeight = targetHeight || 256;
      }

      // Check in-memory cache for dynamic resized variants
      const cacheKey = `${key}_w${targetWidth || ''}_h${targetHeight || ''}`;
      if (resizedAssetCache.has(cacheKey)) {
        const cached = resizedAssetCache.get(cacheKey)!;
        reply.raw.setHeader("Content-Type", cached.contentType);
        reply.raw.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        return reply.send(cached.buffer);
      }

      const storage = await getStorage();
      const s3Res = await storage.getObject(`assets/${key}`);
      
      let contentType = "";
      if (key.endsWith(".jpg") || key.endsWith(".jpeg")) contentType = "image/jpeg";
      else if (key.endsWith(".png")) contentType = "image/png";
      else if (key.endsWith(".svg")) contentType = "image/svg+xml";
      else if (key.endsWith(".gif")) contentType = "image/gif";
      else if (key.endsWith(".webp")) contentType = "image/webp";
      else if (key.endsWith(".ico")) contentType = "image/x-icon";
      else contentType = s3Res.headers.get("Content-Type") || "application/octet-stream";

      const rawArrayBuffer = await s3Res.arrayBuffer();
      let buffer = Buffer.from(rawArrayBuffer);

      // Perform dynamic resizing if dimension params are requested and format is raster image
      const isRaster = /\.(jpe?g|png|webp)$/i.test(key) || /^image\/(jpeg|png|webp)/i.test(contentType);
      if (isRaster && (targetWidth || targetHeight)) {
        try {
          const image = await Jimp.read(buffer);
          const curW = image.width;
          const curH = image.height;

          let finalW = targetWidth;
          let finalH = targetHeight;

          // Preserve aspect ratio if only one dimension provided
          if (finalW && !finalH) {
            finalH = Math.round((curH * finalW) / curW) || 1;
          } else if (finalH && !finalW) {
            finalW = Math.round((curW * finalH) / curH) || 1;
          } else if (finalW && finalH) {
            // Proportional fit within target bounds
            if (curW / curH > finalW / finalH) {
              finalH = Math.round((curH * finalW) / curW) || 1;
            } else {
              finalW = Math.round((curW * finalH) / curH) || 1;
            }
          }

          if (finalW && finalH && (finalW !== curW || finalH !== curH)) {
            image.resize({ w: finalW, h: finalH });
            const mime = contentType.includes("png") ? "image/png" : "image/jpeg";
            buffer = Buffer.from(await image.getBuffer(mime));

            // Keep cache size bounded
            if (resizedAssetCache.size > 200) {
              const firstKey = resizedAssetCache.keys().next().value;
              if (firstKey) resizedAssetCache.delete(firstKey);
            }
            resizedAssetCache.set(cacheKey, { buffer, contentType });
          }
        } catch (resizeErr: any) {
          request.log.warn(`Dynamic resize error for ${key}: ${resizeErr.message}`);
        }
      }

      reply.raw.setHeader("Content-Type", contentType);
      reply.raw.setHeader("Cache-Control", "public, max-age=86400");
      return reply.send(buffer);
    } catch (err: any) {
      return reply.code(404).send("Asset Not Found");
    }
  });

  // Public blog routes
  app.get("/blog", async (request, reply) => {
    try {
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      const res = await database("cms_settings").execute();
      const rawSettings = res.data[0];
      if (!rawSettings || !rawSettings.isBlogEnabled) {
        return reply.code(404).send("Blog module is disabled");
      }

      const storage = await getStorage();
      let indexHtml: string;
      try {
        indexHtml = await storage.getObjectAsText("blog/index.html");
      } catch (err) {
        request.log.info("Blog index not found in storage, rebuilding...");
        await rebuildBlogSite();
        indexHtml = await storage.getObjectAsText("blog/index.html");
      }
      
      reply.header("Content-Type", "text/html");
      return reply.send(indexHtml);
    } catch (err: any) {
      return reply.code(404).send("Blog index not found in storage");
    }
  });

  app.get("/blog/:postSlug", async (request: any, reply) => {
    try {
      const { postSlug } = request.params;
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      const res = await database("cms_settings").execute();
      const rawSettings = res.data[0];
      if (!rawSettings || !rawSettings.isBlogEnabled) {
        return reply.code(404).send("Blog module is disabled");
      }

      const storage = await getStorage();
      const postHtml = await storage.getObjectAsText(`blog/${postSlug}/index.html`);
      reply.header("Content-Type", "text/html");
      return reply.send(postHtml);
    } catch (err) {
      return reply.code(404).send("Blog post not found in storage");
    }
  });

  // Public store routes
  app.get("/store", async (request, reply) => {
    try {
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      const res = await database("cms_settings").execute();
      const rawSettings = res.data[0];
      if (!rawSettings || !rawSettings.isStoreEnabled) {
        return reply.code(404).send("Store module is disabled");
      }

      const storage = await getStorage();
      let indexHtml: string;
      try {
        indexHtml = await storage.getObjectAsText("store/index.html");
      } catch (err) {
        request.log.info("Store index not found in storage, rebuilding...");
        await rebuildStoreSite();
        indexHtml = await storage.getObjectAsText("store/index.html");
      }
      
      reply.header("Content-Type", "text/html");
      return reply.send(indexHtml);
    } catch (err: any) {
      return reply.code(404).send("Store index not found in storage");
    }
  });

  app.get("/store/:productSlug", async (request: any, reply) => {
    try {
      const { productSlug } = request.params;
      const dbName = process.env.SWIFTBASE_DATABASE_NAME || "cms";
      const database = db(dbName);
      const res = await database("cms_settings").execute();
      const rawSettings = res.data[0];
      if (!rawSettings || !rawSettings.isStoreEnabled) {
        return reply.code(404).send("Store module is disabled");
      }

      const storage = await getStorage();
      const productHtml = await storage.getObjectAsText(`store/${productSlug}/index.html`);
      reply.header("Content-Type", "text/html");
      return reply.send(productHtml);
    } catch (err) {
      return reply.code(404).send("Product not found in storage");
    }
  });

  app.get("/checkout/success", async (request: any, reply) => {
    try {
      const { session_id } = request.query || {};
      const html = await renderCheckoutSuccessHtml(session_id);
      reply.header("Content-Type", "text/html");
      return reply.send(html);
    } catch (err: any) {
      request.log.error(`Checkout success page render error: ${err.message}`);
      return reply.code(500).send("Unable to render checkout confirmation.");
    }
  });


  app.get("/admin", async (request, reply) => {
    return reply.redirect("/admin/");
  });

  // Public extension frontend host routes (download hub, redemption, etc.)
  app.get("/download/*", async (request, reply) => {
    return reply.sendFile("index.html");
  });
  app.get("/redeem", async (request, reply) => {
    return reply.sendFile("index.html");
  });
  app.get("/ext-public/*", async (request, reply) => {
    return reply.sendFile("index.html");
  });

  app.get("/:slug", async (request: any, reply) => {
    const { slug } = request.params;
    if (slug === "admin") {
      return reply.redirect("/admin/");
    }
    if (slug === "api" || slug === "blog" || slug === "store" || slug === "checkout" || slug === "download" || slug === "redeem" || slug === "ext-public") {
      return reply.code(404).send({ error: "Not Found" });
    }
    return servePage(request, reply, slug);
  });

  // Fallback route to serve SPA frontend
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith("/api")) {
      return reply.code(404).send({ error: "API Route Not Found" });
    }
    // Allow SPA frontend to handle /admin, extension public routes, or any registered client route
    if (
      request.url.startsWith("/admin") ||
      request.url.startsWith("/download") ||
      request.url.startsWith("/redeem") ||
      request.url.startsWith("/ext-public") ||
      request.headers.accept?.includes("text/html")
    ) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not Found" });
  });

  // 4. Register REST API Routes
  app.register(async (api) => {
    registerPageRoutes(api);
    registerBlogRoutes(api);
    registerStoreRoutes(api);
    registerAnalyticsRoutes(api);
    registerAIRoutes(api);
    registerAssetRoutes(api);
    registerSearchRoutes(api);
    registerCommentRoutes(api);
    registerExtensionRoutes(api);
  }, { prefix: "/api", bodyLimit: 52428800 });


  // 5. Start Listening
  const port = parseInt(process.env.PORT || "3000", 10);
  try {
    await app.listen({ port, host: "0.0.0.0" });
    console.log(`SBCMS Backend running on http://localhost:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
