import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
const home = fs.mkdtempSync(os.tmpdir() + "/fvs-"),
  dir = home + "/FVS-Publish/";
fs.mkdirSync(dir);
fs.writeFileSync(
  dir + "sample.png",
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
fs.writeFileSync(dir + "bad.jpg", "bad");
fs.symlinkSync(dir + "sample.png", dir + "link.png");
const c = new Client({ name: "qa", version: "1" });
await c.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ["dist/index.cjs"],
    env: { HOME: home },
  }),
);
const call = (name, args) =>
  c.callTool({ name, arguments: args }, undefined, { timeout: 120000 });
try {
  assert.equal((await c.listTools()).tools.length, 4);
  for (const file of [
    "../test.png",
    "bad.jpg",
    "link.png",
    "none.jpg",
    "sample.png",
  ])
    assert.equal(
      (await call("upload_image", { file, confirmed: file !== "sample.png" }))
        .isError,
      true,
    );
  assert.equal(
    (
      await call("upload_images", {
        files: Array(6).fill("sample.png"),
        confirmed: true,
      })
    ).isError,
    true,
  );
  console.log("protocol + negative tests passed");
  if (process.argv.includes("--live")) {
    console.log((await call("check_connection", {})).content);
    const res = await call("upload_images", {
      files: ["sample.png", "bad.jpg"],
      confirmed: true,
    });
    console.log(res.content);
    const [first, second] = JSON.parse(res.content[0].text);
    assert(first.viewer && !first.direct && second.error);
    assert.equal(
      (await call("get_embed_codes", { viewer: first.viewer })).isError,
      false,
    );
  }
} finally {
  await c.close();
  fs.rmSync(home, { recursive: true });
}
