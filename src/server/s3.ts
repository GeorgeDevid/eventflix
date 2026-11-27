import "server-only";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { derivedKeys, PART_SIZE, partCount } from "@/lib/media";
import { awsCredentials } from "./aws-credentials";
import { env } from "./env";

const UPLOAD_URL_TTL = 60 * 60; // 1 hour: long videos on slow Wi-Fi
const DOWNLOAD_URL_TTL = 10 * 60;

let client: S3Client | undefined;
function s3() {
  // WHEN_REQUIRED keeps the SDK from adding checksum headers the browser would also have to send.
  client ??= new S3Client({
    region: env.awsRegion,
    credentials: awsCredentials(),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    // Local development only: point at scripts/fake-s3.mjs instead of AWS.
    ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true } : {}),
  });
  return client;
}

export type UploadPlan =
  | { kind: "single"; key: string; url: string }
  | { kind: "multipart"; key: string; uploadId: string; partSize: number; urls: string[] };

/**
 * Presigned URLs for a browser to upload one file straight to S3 (EF-121).
 * The caller must already have checked album ownership and the file with checkUpload().
 */
export async function planUpload(key: string, contentType: string, bytes: number): Promise<UploadPlan> {
  if (bytes <= PART_SIZE) {
    const url = await getSignedUrl(
      s3(),
      new PutObjectCommand({ Bucket: env.bucket, Key: key, ContentType: contentType }),
      { expiresIn: UPLOAD_URL_TTL },
    );
    return { kind: "single", key, url };
  }

  const created = await s3().send(
    new CreateMultipartUploadCommand({ Bucket: env.bucket, Key: key, ContentType: contentType }),
  );
  const uploadId = created.UploadId;
  if (!uploadId) throw new Error("S3 did not return an upload id");

  const urls = await Promise.all(
    Array.from({ length: partCount(bytes) }, (_, i) =>
      getSignedUrl(
        s3(),
        new UploadPartCommand({ Bucket: env.bucket, Key: key, UploadId: uploadId, PartNumber: i + 1 }),
        { expiresIn: UPLOAD_URL_TTL },
      ),
    ),
  );
  return { kind: "multipart", key, uploadId, partSize: PART_SIZE, urls };
}

export async function completeUpload(
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
) {
  await s3().send(
    new CompleteMultipartUploadCommand({
      Bucket: env.bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: [...parts]
          .sort((a, b) => a.partNumber - b.partNumber)
          .map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
      },
    }),
  );
}

export async function abortUpload(key: string, uploadId: string) {
  await s3().send(new AbortMultipartUploadCommand({ Bucket: env.bucket, Key: key, UploadId: uploadId }));
}

/** "Download original" link, only when the album owner allows it (EF-205). */
export async function originalDownloadUrl(key: string, filename: string) {
  const safeName = filename.replace(/[^\w.\- ]+/g, "_");
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: env.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL },
  );
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env.bucket, Key: key }));
  if (!res.Body) throw new Error(`Empty object ${key}`);
  return Buffer.from(await res.Body.transformToByteArray());
}

export async function putObjectBuffer(key: string, body: Buffer, contentType: string) {
  await s3().send(
    new PutObjectCommand({
      Bucket: env.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "private, max-age=31536000, immutable",
    }),
  );
}

/** Short-lived S3 link, used for viewing when CloudFront isn't configured (local development). */
export async function s3ViewUrl(key: string, ttlSeconds = DOWNLOAD_URL_TTL) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: env.bucket, Key: key }), {
    expiresIn: ttlSeconds,
  });
}

/**
 * Removes a deleted item's original and everything made from it (EF-143). Best effort: the bucket
 * keeps old versions for a while (versioning + lifecycle), so a failure here loses nothing.
 */
export async function deleteMediaObjects(mediaId: string, originalKey: string) {
  const keys = new Set([originalKey]);
  const prefix = derivedKeys(mediaId).prefix;
  try {
    let token: string | undefined;
    do {
      const page = await s3().send(
        new ListObjectsV2Command({ Bucket: env.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const o of page.Contents ?? []) if (o.Key) keys.add(o.Key);
      token = page.NextContinuationToken;
    } while (token);
  } catch (err) {
    console.error(`Couldn't list ${prefix}`, err);
  }
  await Promise.all(
    [...keys].map((Key) =>
      s3()
        .send(new DeleteObjectCommand({ Bucket: env.bucket, Key }))
        .catch((err) => console.error(`Couldn't delete ${Key}`, err)),
    ),
  );
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: env.bucket, Key: key }));
}
