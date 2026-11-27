/**
 * Photo processing (EF-122): thumbnails and display copies in WebP, rotated upright,
 * with all metadata (including GPS location) removed from the copies people see.
 */
import exifReader from "exif-reader";
import decodeHeic from "heic-decode";
import sharp, { type Sharp } from "sharp";

export const THUMB_SIZE = 480;
export const DISPLAY_SIZE = 1920;

export type ProcessedPhoto = {
  thumb: Buffer;
  display: Buffer;
  width: number;
  height: number;
  takenAt: Date | null;
};

function isHeif(buf: Buffer, contentType?: string) {
  if (contentType && /image\/hei[cf]/i.test(contentType)) return true;
  // ISO-BMFF "ftyp" box with a HEIF brand.
  const brand = buf.subarray(8, 12).toString("latin1");
  return (
    buf.subarray(4, 8).toString("latin1") === "ftyp" &&
    ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(brand)
  );
}

function exifDate(exif: Buffer | undefined): Date | null {
  if (!exif) return null;
  try {
    const tags = exifReader(exif);
    const value = tags.Photo?.DateTimeOriginal ?? tags.Image?.DateTime;
    return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null;
  } catch {
    return null;
  }
}

/** HEIC files carry EXIF in an "Exif\0\0"-prefixed item; find it without a full parser. */
function heifExif(buf: Buffer): Buffer | undefined {
  const at = buf.indexOf("Exif\0\0", 0, "latin1");
  return at >= 0 ? buf.subarray(at) : undefined;
}

async function open(
  input: Buffer,
  contentType?: string,
): Promise<{ image: Sharp; width: number; height: number; exif?: Buffer }> {
  if (isHeif(input, contentType)) {
    // libheif applies the file's own rotation, so the pixels come out upright.
    const { width, height, data } = await decodeHeic({ buffer: new Uint8Array(input) });
    const image = sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
      raw: { width, height, channels: 4 },
    });
    return { image, width, height, exif: heifExif(input) };
  }
  const meta = await sharp(input, { failOn: "none" }).metadata();
  const quarterTurn = (meta.orientation ?? 1) >= 5;
  return {
    image: sharp(input, { failOn: "none" }).rotate(), // apply EXIF orientation
    width: (quarterTurn ? meta.height : meta.width) ?? 0,
    height: (quarterTurn ? meta.width : meta.height) ?? 0,
    exif: meta.exif,
  };
}

export async function processPhoto(input: Buffer, contentType?: string): Promise<ProcessedPhoto> {
  const { image, width, height, exif } = await open(input, contentType);
  // sharp drops all metadata unless asked to keep it, so the copies carry no EXIF or GPS.
  const [thumb, display] = await Promise.all([
    image
      .clone()
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer(),
    image
      .clone()
      .resize(DISPLAY_SIZE, DISPLAY_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer(),
  ]);
  return { thumb, display, width, height, takenAt: exifDate(exif) };
}

export const AVATAR_SIZE = 256;

/** EF-105: a square, upright profile photo with no metadata. */
export async function makeAvatar(input: Buffer, contentType?: string): Promise<Buffer> {
  const { image } = await open(input, contentType);
  return image
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "attention" })
    .webp({ quality: 82 })
    .toBuffer();
}
