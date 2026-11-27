/**
 * EF-123 video pipeline. A job turns originals/… into derived/{id}/poster.jpg, hls/… and meta.json (written last).
 * In AWS the job runs on CodeBuild (infra/video); locally, VIDEO_TRANSCODER=local runs the same script with ffmpeg.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { CodeBuildClient, StartBuildCommand } from "@aws-sdk/client-codebuild";
import type { PrismaClient } from "@prisma/client";
import { derivedKeys } from "@/lib/media";
import { awsCredentials } from "./aws-credentials";
import type { Storage } from "./processing";

const run = promisify(execFile);

export type VideoJobTarget = { id: string; originalKey: string };

export async function startVideoJob(
  item: VideoJobTarget,
  storage: Storage,
): Promise<"codebuild" | "local" | "none"> {
  const project = process.env.VIDEO_CODEBUILD_PROJECT;
  if (project) {
    const client = new CodeBuildClient({
      region: process.env.S3_REGION ?? "us-east-2",
      credentials: awsCredentials(),
    });
    await client.send(
      new StartBuildCommand({
        projectName: project,
        environmentVariablesOverride: [
          { name: "BUCKET", value: process.env.S3_BUCKET!, type: "PLAINTEXT" },
          { name: "SRC_KEY", value: item.originalKey, type: "PLAINTEXT" },
          { name: "DEST_PREFIX", value: derivedKeys(item.id).prefix, type: "PLAINTEXT" },
        ],
      }),
    );
    return "codebuild";
  }
  if (process.env.VIDEO_TRANSCODER === "local") {
    await transcodeLocally(item, storage);
    return "local";
  }
  return "none";
}

const contentTypes: Record<string, string> = {
  m3u8: "application/vnd.apple.mpegurl",
  ts: "video/mp2t",
  jpg: "image/jpeg",
  json: "application/json",
};

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])),
  );
  return nested.flat();
}

export async function transcodeLocally(item: VideoJobTarget, storage: Storage) {
  const work = await mkdtemp(join(tmpdir(), "eventflix-video-"));
  try {
    const input = join(work, "in");
    const out = join(work, "out");
    await writeFile(input, await storage.get(item.originalKey));
    await run("bash", [join(process.cwd(), "infra/video/transcode.sh"), input, out], {
      maxBuffer: 10 * 1024 * 1024,
    });
    const prefix = derivedKeys(item.id).prefix;
    const files = (await walk(out)).filter((f) => !f.endsWith("meta.json"));
    for (const f of files) {
      const ext = f.split(".").pop() ?? "";
      await storage.put(
        prefix + relative(out, f),
        await readFile(f),
        contentTypes[ext] ?? "application/octet-stream",
      );
    }
    // meta.json last: its presence means the job finished.
    await storage.put(prefix + "meta.json", await readFile(join(out, "meta.json")), "application/json");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

type Meta = { durationSec: number; width: number; height: number; hasAudio: boolean };

/** Marks a PROCESSING video READY once its job has written meta.json. Returns true when it changed. */
export async function reconcileVideo(db: PrismaClient, mediaId: string, storage: Storage): Promise<boolean> {
  const keys = derivedKeys(mediaId);
  let meta: Meta;
  try {
    meta = JSON.parse((await storage.get(keys.prefix + "meta.json")).toString("utf8"));
  } catch {
    return false; // job still running
  }
  const res = await db.mediaItem.updateMany({
    where: { id: mediaId, type: "VIDEO", status: "PROCESSING" },
    data: {
      status: "READY",
      posterKey: keys.poster,
      hlsKey: keys.hlsMaster,
      durationSec: Number(meta.durationSec) || null,
      width: Math.round(Number(meta.width)) || null,
      height: Math.round(Number(meta.height)) || null,
    },
  });
  return res.count === 1;
}
