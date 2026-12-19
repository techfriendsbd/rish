import sharp from "sharp";
import { publicOfferPhoto } from "@rish/core/catalog";
import { privateFile, validId, vendorEndpoint } from "@rish/core/vendor/http";

const widths = new Set([160, 320, 480, 640, 960, 1280]);
export async function GET(request: Request, { params }: RouteContext<"/api/catalog/photos/[id]">) {
  return vendorEndpoint(async () => {
    // Check current approval and shop visibility for every size, including thumbnails.
    const file = await publicOfferPhoto(validId((await params).id));
    const width = Number(new URL(request.url).searchParams.get("w"));
    if (!widths.has(width)) return privateFile(file, true);
    try {
      const content = await sharp(file.content, { limitInputPixels: 40_000_000 }).autoOrient()
        .resize({ width, height: width, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
      return privateFile({ ...file, content, mime: "image/webp", name: file.name.replace(/\.[^.]+$/, "") + ".webp" }, true);
    } catch {
      // Existing approved files remain viewable when an older upload cannot be decoded.
      return privateFile(file, true);
    }
  });
}
