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
    args: ["--require","./fixture.cjs","dist/index.cjs"],
    env: { HOME: home,FVS_API_KEY:"fake-personal" },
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
        files: Array(51).fill("sample.png"),
        confirmed: true,
      })
    ).isError,
    true,
  );
  console.log("protocol + negative tests passed");

fs.copyFileSync(dir+'sample.png',dir+'reject.png')
fs.copyFileSync(dir+'sample.png',dir+'тест фото.png')
fs.writeFileSync(dir+'big.png','x')
fs.truncateSync(dir+'big.png',104857601)
const r=await call('upload_images',{files:['тест фото.png','reject.png','big.png'],confirmed:true})
const [ok,fail,big]=JSON.parse(r.content[0].text)
assert(ok.direct && ok.markdown.includes(ok.direct)&&ok.bbcode.includes(ok.direct)&&ok.html.includes(ok.direct))
assert(fail.error.includes("ключ") && big.error && !JSON.stringify(r).includes('hidden-delete'))
console.log('Pro mock OK',fail.error,big.error)
} finally {
  await c.close();
  fs.rmSync(home, { recursive: true });
}
