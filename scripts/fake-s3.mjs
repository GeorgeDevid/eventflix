#!/usr/bin/env node
// Minimal S3 stand-in for local development and browser tests: PUT object, multipart create/part/complete/abort, GET.
// Signatures are not checked. Usage: node scripts/fake-s3.mjs [port] [dir]   then set S3_ENDPOINT=http://localhost:<port>
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const port = Number(process.argv[2] ?? 4566);
const root = process.argv[3] ?? "/tmp/fake-s3";
mkdirSync(root, { recursive: true });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,PUT,POST,DELETE,HEAD",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "ETag",
};
const md5 = (b) => `"${createHash("md5").update(b).digest("hex")}"`;
const body = (req) =>
  new Promise((res) => {
    const c = [];
    req.on("data", (d) => c.push(d));
    req.on("end", () => res(Buffer.concat(c)));
  });
const xml = (res, s) => {
  res.writeHead(200, { ...cors, "Content-Type": "application/xml" });
  res.end(`<?xml version="1.0" encoding="UTF-8"?>${s}`);
};

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const [, bucket, ...rest] = url.pathname.split("/");
  const key = decodeURIComponent(rest.join("/"));
  const file = join(root, bucket, key);
  const uploadId = url.searchParams.get("uploadId");
  const partDir = uploadId ? join(root, ".uploads", uploadId) : "";
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === "POST" && url.searchParams.has("uploads")) {
      const id = randomUUID();
      mkdirSync(join(root, ".uploads", id), { recursive: true });
      return xml(
        res,
        `<InitiateMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${key}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`,
      );
    }
    if (req.method === "PUT" && uploadId) {
      if (!existsSync(partDir)) {
        res.writeHead(404, cors);
        return res.end("NoSuchUpload");
      }
      const data = await body(req);
      writeFileSync(join(partDir, String(url.searchParams.get("partNumber")).padStart(5, "0")), data);
      res.writeHead(200, { ...cors, ETag: md5(data) });
      return res.end();
    }
    if (req.method === "POST" && uploadId) {
      await body(req);
      const parts = readdirSync(partDir)
        .sort()
        .map((p) => readFileSync(join(partDir, p)));
      const all = Buffer.concat(parts);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, all);
      rmSync(partDir, { recursive: true, force: true });
      return xml(
        res,
        `<CompleteMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${key}</Key><ETag>${md5(all)}</ETag></CompleteMultipartUploadResult>`,
      );
    }
    if (req.method === "DELETE" && uploadId) {
      rmSync(partDir, { recursive: true, force: true });
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === "PUT") {
      const data = await body(req);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, data);
      if (req.headers["content-type"]) writeFileSync(file + ".__type", req.headers["content-type"]);
      res.writeHead(200, { ...cors, ETag: md5(data) });
      return res.end();
    }
    if (req.method === "GET" || req.method === "HEAD") {
      if (!existsSync(file)) {
        res.writeHead(404, cors);
        return res.end();
      }
      const data = readFileSync(file);
      const type = existsSync(file + ".__type")
        ? readFileSync(file + ".__type", "utf8")
        : "application/octet-stream";
      res.writeHead(200, { ...cors, "Content-Type": type, "Content-Length": data.length, ETag: md5(data) });
      return res.end(req.method === "GET" ? data : undefined);
    }
    res.writeHead(400, cors);
    res.end();
  } catch (err) {
    res.writeHead(500, cors);
    res.end(String(err));
  }
}).listen(port, () => console.log(`fake S3 on http://localhost:${port} → ${root}`));
