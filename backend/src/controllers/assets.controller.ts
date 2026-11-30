import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { Jimp } from "jimp";
import { getStorage } from "../storage.helper.js";

export async function generateMissingThumbnails() {
  const storage = await getStorage();
  
  try {
    const result = await storage.listObjects({ prefix: "assets/" });
    const rawItems: any[] = Array.isArray(result) 
      ? result 
      : (Array.isArray((result as any)?.contents) ? (result as any).contents : []);

    const objects = rawItems.map((obj: any) => ({
      key: obj.key || (obj.path && obj.name ? `${obj.path}/${obj.name}` : obj.name || ""),
      size: obj.size || 0,
      lastModified: obj.lastModified || obj.modified
    }));
    
    // Filter for primary images
    const primaryImages = objects.filter(obj => 
      obj.key &&
      obj.key !== "assets/" && 
      !obj.key.startsWith("assets/thumb_") &&
      !obj.key.startsWith("thumb_") &&
      /\.(jpe?g|png|webp|gif)$/i.test(obj.key)
    );

    console.log(`[Thumbnail Worker] Found ${primaryImages.length} images. Checking for missing thumbnails...`);

    for (const img of primaryImages) {
      const filename = img.key.replace(/^assets\//, "");
      const thumbKey = `assets/thumb_${filename}`;
      
      const thumbExists = objects.some(obj => obj.key === thumbKey || obj.key === `thumb_${filename}`);
      if (!thumbExists) {
        console.log(`[Thumbnail Worker] Generating thumbnail for ${img.key}...`);
        try {
          const originalRes = await storage.getObject(img.key);
          const originalBuffer = await originalRes.arrayBuffer();
          
          const image = await Jimp.read(Buffer.from(originalBuffer));
          
          const w = image.width;
          const h = image.height;
          let newWidth = 256;
          let newHeight = 256;
          if (w > h) {
            newHeight = Math.round((h * 256) / w) || 1;
          } else {
            newWidth = Math.round((w * 256) / h) || 1;
          }
          
          image.resize({ w: newWidth, h: newHeight });
          const thumbBuffer = await image.getBuffer("image/jpeg");
          
          await storage.putObject(thumbKey, thumbBuffer, { contentType: "image/jpeg" });
          console.log(`[Thumbnail Worker] Created thumbnail ${thumbKey}`);
        } catch (innerErr) {
          console.error(`[Thumbnail Worker] Failed to create thumbnail for ${img.key}:`, innerErr);
        }
      }
    }
    console.log("[Thumbnail Worker] Complete check.");
  } catch (err) {
    console.error("[Thumbnail Worker] Error scanning bucket objects:", err);
  }
}

export function registerAssetRoutes(app: FastifyInstance) {
  // Trigger background check for missing thumbnails on startup
  generateMissingThumbnails().catch(err => {
    app.log.error(`Failed to generate missing thumbnails: ${err.message}`);
  });

  // List all uploaded assets
  app.get("/assets", async (request, reply) => {
    try {
      const storage = await getStorage();
      const result = await storage.listObjects({ prefix: "assets/" });
      
      const rawItems: any[] = Array.isArray(result) 
        ? result 
        : (Array.isArray((result as any)?.contents) ? (result as any).contents : []);

      const assets = rawItems
        .map((obj: any) => {
          const rawKey = obj.key || (obj.path && obj.name ? `${obj.path}/${obj.name}` : obj.name || "");
          const filename = rawKey.replace(/^assets\//, "").replace(/^\//, "");
          return {
            name: filename,
            key: rawKey.startsWith("assets/") ? rawKey : `assets/${rawKey}`,
            size: obj.size || 0,
            lastModified: obj.lastModified || obj.modified,
            url: `/assets/${filename}`,
            thumbnailUrl: `/assets/thumb_${filename}`
          };
        })
        .filter(obj => obj.name && obj.name !== "assets" && !obj.name.startsWith("thumb_"));

      return reply.send(assets);
    } catch (err: any) {
      return reply.status(500).send({ message: err.message });
    }
  });

  // Base64 image upload
  app.post("/assets/upload", { bodyLimit: 52428800 }, async (
    request: FastifyRequest<{ Body: { name: string; contentType: string; base64: string; thumbBase64?: string } }>,
    reply
  ) => {
    try {
      const { name, contentType, base64, thumbBase64 } = request.body;
      if (!name || !base64) {
        return reply.status(400).send({ message: "Missing file name or base64 content" });
      }

      // Sanitize filename to prevent path traversal
      const safeName = name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      const targetKey = `assets/${safeName}`;

      let buffer = Buffer.from(base64, "base64");
      let finalContentType = contentType || "application/octet-stream";
      let autoThumbBuffer: Buffer | null = thumbBase64 ? Buffer.from(thumbBase64, "base64") : null;

      // Automatically optimize web images & generate thumbnails if needed
      const isRasterImage = /\.(jpe?g|png|webp)$/i.test(safeName) || (contentType && /^image\/(jpeg|png|webp)/i.test(contentType));
      if (isRasterImage) {
        try {
          const image = await Jimp.read(buffer);
          const origW = image.width;
          const origH = image.height;
          const MAX_DIM = 1920;

          // If image is larger than 1920px, downscale proportionally to conserve bandwidth
          if (origW > MAX_DIM || origH > MAX_DIM) {
            let targetW = MAX_DIM;
            let targetH = MAX_DIM;
            if (origW > origH) {
              targetH = Math.round((origH * MAX_DIM) / origW);
            } else {
              targetW = Math.round((origW * MAX_DIM) / origH);
            }
            image.resize({ w: targetW, h: targetH });
            const mime = finalContentType.includes("png") ? "image/png" : "image/jpeg";
            buffer = Buffer.from(await image.getBuffer(mime));
          }

          // Generate thumbnail if missing
          if (!autoThumbBuffer) {
            const thumbImg = image.clone();
            const THUMB_DIM = 256;
            let tW = THUMB_DIM;
            let tH = THUMB_DIM;
            if (thumbImg.width > thumbImg.height) {
              tH = Math.round((thumbImg.height * THUMB_DIM) / thumbImg.width) || 1;
            } else {
              tW = Math.round((thumbImg.width * THUMB_DIM) / thumbImg.height) || 1;
            }
            thumbImg.resize({ w: tW, h: tH });
            autoThumbBuffer = Buffer.from(await thumbImg.getBuffer("image/jpeg"));
          }
        } catch (jimpErr: any) {
          request.log.warn(`[Asset Upload] Jimp optimization skipped for ${safeName}: ${jimpErr.message}`);
        }
      }

      const storage = await getStorage();
      await storage.putObject(targetKey, buffer, { contentType: finalContentType });

      // Save thumbnail
      if (autoThumbBuffer) {
        await storage.putObject(`assets/thumb_${safeName}`, autoThumbBuffer, { contentType: "image/jpeg" });
      }

      return reply.send({
        success: true,
        name: safeName,
        url: `/assets/${safeName}`,
        thumbnailUrl: `/assets/thumb_${safeName}`
      });
    } catch (err: any) {
      request.log.error(err, `Upload error for asset: ${err.message}`);
      return reply.status(500).send({ message: err.message });
    }
  });

  // Delete an asset
  app.delete("/assets/:name", async (
    request: FastifyRequest<{ Params: { name: string } }>,
    reply
  ) => {
    try {
      const { name } = request.params;
      const safeName = name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      const targetKey = `assets/${safeName}`;

      const storage = await getStorage();
      await storage.deleteObject(targetKey);
      
      // Attempt thumbnail deletion silently
      await storage.deleteObject(`assets/thumb_${safeName}`).catch(() => {});

      return reply.send({ success: true });
    } catch (err: any) {
      return reply.status(500).send({ message: err.message });
    }
  });
}
