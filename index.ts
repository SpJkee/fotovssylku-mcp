#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { open, realpath, lstat } from "node:fs/promises";
import { constants } from "node:fs";
import { join, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
const root = join(realpathSync(homedir()), "FVS-Publish"),
  site = "https://fotovssylku.ru";
const key = process.env.FVS_API_KEY?.trim();
if (
  process.env.FVS_API_KEY !== undefined &&
  (!key || key.startsWith("sharex-guest-"))
)
  throw Error(
    "Для гостя удалите переменную FVS_API_KEY. Для Про укажите личный ключ.",
  );
const max = key ? 50 : 5,
  limit = (key ? 100 : 20) * 1048576;
const server = new McpServer({ name: "fvs-mcp", version: "0.1.2" });
const reply = (data: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
  isError,
});
class UserError extends Error {}
class Uncertain extends UserError {}
const uncertain =
  "Не удалось подтвердить загрузку. Фото могло сохраниться. Проверьте результат перед повтором.";
async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(site + path, {
    ...options,
    signal: AbortSignal.timeout(90000),
    redirect: "error",
    headers: { "User-Agent": "FVS-MCP/0.1.2", ...options.headers },
  });
  if (!res.ok) {
    if (res.status >= 500 || res.status === 408)
      throw new Uncertain("Сбой сервера (" + res.status + "). " + uncertain);
    let invalidKey = false;
    if (res.status === 400 && options.method === "POST") {
      const body = await res.json().catch(() => null);
      invalidKey = ["Invalid API key.", "Personal API access requires the Pro plan."].includes(
        body?.error?.message,
      );
    }
    throw new UserError(
      invalidKey || [401, 403].includes(res.status)
        ? key
          ? "Не удалось подтвердить доступ. Проверьте личный ключ API и убедитесь, что тариф «Про» активен."
          : "Гостевая загрузка недоступна. Попробуйте позже."
        : res.status === 429
          ? "Слишком много запросов. Повторите позже."
          : res.status === 413
            ? "Файл слишком большой для сервера."
            : "Сайт отклонил запрос (" + res.status + "). Проверьте файл.",
    );
  }
  return (await res.json()) as any;
}
async function auth() {
  if (key) return key;
  const guest = (await request("/help/sharex/fvs-guest.sxcu")).Headers?.[
    "X-API-Key"
  ];
  if (typeof guest !== "string" || !guest.startsWith("sharex-guest-"))
    throw Error("Гостевой доступ недоступен");
  return guest;
}
const files = new Map<string, { viewer: string; direct?: string }>();
function codes({ viewer, direct }: { viewer: string; direct?: string }) {
  return direct
    ? {
        markdown: "![Фото](" + direct + ")",
        html: '<img src="' + direct + '" alt="Фото">',
        bbcode: "[img]" + direct + "[/img]",
      }
    : {
        markdown: "[Фото](" + viewer + ")",
        html: '<a href="' + viewer + '">Фото</a>',
        bbcode: "[url=" + viewer + "]Фото[/url]",
      };
}
// Check the container structure locally. Decoding the image is still the API's job.
function validContainer(b: Buffer, type: string) {
  if (type === "png") {
    let data = false;
    for (let p = 8; p + 12 <= b.length;) {
      const n = b.readUInt32BE(p),
        tag = b.toString("latin1", p + 4, p + 8),
        end = p + 8 + n;
      if (
        end + 4 > b.length ||
        crc32(b.subarray(p + 4, end)) !== b.readUInt32BE(end)
      )
        return false;
      if (
        p === 8 &&
        (tag !== "IHDR" ||
          n !== 13 ||
          !b.readUInt32BE(16) ||
          !b.readUInt32BE(20))
      )
        return false;
      if (tag === "IDAT" && n) data = true;
      if (tag === "IEND") return data && n === 0 && end + 4 === b.length;
      p = end + 4;
    }
    return false;
  }
  if (type === "jpeg") {
    let frame = false;
    for (let p = 2; p + 4 <= b.length;) {
      if (b[p++] !== 255) return false;
      while (b[p] === 255) p++;
      const tag = b[p++];
      if (p + 2 > b.length) return false;
      const n = b.readUInt16BE(p);
      if (n < 2 || p + n > b.length) return false;
      if (
        tag >= 192 &&
        tag <= 207 &&
        ![196, 200, 204].includes(tag) &&
        n >= 8 &&
        b.readUInt16BE(p + 3) &&
        b.readUInt16BE(p + 5)
      )
        frame = true;
      if (tag === 218)
        return (
          frame && n >= 6 && b.indexOf(Buffer.from([255, 217]), p + n + 1) >= 0
        );
      p += n;
    }
    return false;
  }
  if (type !== "webp" || b.length < 26 || b.readUInt32LE(4) !== b.length - 8)
    return false;
  let frame = false;
  for (let p = 12; p < b.length;) {
    if (p + 8 > b.length) return false;
    const n = b.readUInt32LE(p + 4),
      tag = b.toString("latin1", p, p + 4);
    if (p + 8 + n + (n % 2) > b.length) return false;
    if (
      (tag === "VP8 " &&
        n > 10 &&
        b.subarray(p + 11, p + 14).toString("hex") === "9d012a") ||
      (tag === "VP8L" && n > 5 && b[p + 8] === 47) ||
      (tag === "ANMF" && n > 24)
    )
      frame = true;
    p += 8 + n + (n % 2);
  }
  return frame;
}
async function folderOk() {
  try {
    return (
      (await lstat(root)).isDirectory() &&
      (await realpath(root)) === resolve(root)
    );
  } catch {
    return false;
  }
}
function nameError(name: string) {
  if (
    !name ||
    name.length > 200 ||
    name.startsWith(".") ||
    /[\\/:*?"<>|\p{Cc}\p{Cf}]/u.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)
  )
    return "Укажите только имя файла без пути, до 200 символов.";
  if (!/\.(png|jpe?g|webp)$/i.test(name))
    return "Формат не поддерживается. Выберите PNG, JPG, JPEG или WebP.";
}
type Result = {
  name: string;
  viewer: string;
  direct?: string;
  width?: number;
  height?: number;
  bytes: number;
  markdown: string;
  html: string;
  bbcode: string;
};
const recent = new Map<string, Result | null>();
function remember(id: string, result: Result | null) {
  if (!recent.has(id) && recent.size >= 500)
    recent.delete(recent.keys().next().value!);
  recent.set(id, result);
}
async function send(name: string) {
  const invalid = nameError(name);
  if (invalid) throw new UserError(invalid);
  if (!(await folderOk()))
    throw new UserError(
      "Создайте обычную папку FVS-Publish в домашнем каталоге.",
    );
  const path = join(root, name);
  const before = await lstat(path);
  if (!before.isFile() || before.nlink !== 1 || (await realpath(path)) !== path)
    throw new UserError(
      "Нужен обычный файл в FVS-Publish, без ссылок и вложенных папок.",
    );
  const f = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  let id: string;
  let blob: Blob;
  try {
    const stat = await f.stat();
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.ino !== before.ino ||
      stat.dev !== before.dev
    )
      throw new UserError("Файл изменился. Проверьте его перед загрузкой.");
    if (!stat.size)
      throw new UserError("Файл пуст. Выберите другое изображение.");
    if (stat.size > limit)
      throw new UserError("Размер файла превышает " + limit / 1048576 + " МБ.");
    const bytes = Buffer.alloc(stat.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await f.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );
      if (!bytesRead)
        throw new UserError("Файл изменился. Повторите после сохранения.");
      offset += bytesRead;
    }
    const type =
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
          ? "jpeg"
          : bytes.toString("ascii", 0, 4) === "RIFF" &&
              bytes.toString("ascii", 8, 12) === "WEBP"
            ? "webp"
            : "";
    if (
      !type ||
      name.split(".").pop()!.toLowerCase().replace(/^jpg$/, "jpeg") !== type
    )
      throw new UserError(
        "Содержимое файла не соответствует расширению. Проверьте формат.",
      );
    if (!validContainer(bytes, type))
      throw new UserError(
        "Изображение повреждено или сохранено не полностью. Экспортируйте его заново.",
      );
    id = createHash("sha256")
      .update(name)
      .update("\0")
      .update(bytes)
      .digest("hex");
    const prior = recent.get(id);
    if (prior === null)
      throw new UserError(uncertain + " Повтор в этой сессии заблокирован.");
    if (prior) return { ...prior, reused: true };

    blob = new Blob([bytes], { type: "image/" + type });
  } finally {
    await f.close();
  }
  const body = new FormData();
  body.set("source", blob, name);
  const apiKey = await auth().catch(() => {
    throw new UserError(
      "Не удалось получить настройки гостевой загрузки. Проверьте соединение и повторите позже.",
    );
  });
  let i: any;
  try {
    i = (
      await request("/api/1/upload", {
        method: "POST",
        headers: { "X-API-Key": apiKey },
        body,
      })
    )?.image;
    if (
      typeof i?.url_viewer !== "string" ||
      !i.url_viewer.startsWith(site + "/i/")
    )
      throw new Uncertain(uncertain);
  } catch (e) {
    if (e instanceof UserError && !(e instanceof Uncertain)) throw e;
    remember(id, null);
    throw e instanceof Uncertain ? e : new Uncertain(uncertain);
  }
  const viewer: string = i.url_viewer;
  const direct =
    key &&
    typeof i.url === "string" &&
    i.url.startsWith("https://fs.oblakoteka.ru/")
      ? i.url
      : undefined;
  const link = { viewer, direct };
  if (files.size >= 500) files.delete(files.keys().next().value!);
  files.set(viewer, link);
  const result = {
    name,
    ...link,
    width: i.width,
    height: i.height,
    bytes: blob.size,
    ...codes(link),
  };
  remember(id, result);
  return result;
}
let busy = false;
async function batch(names: string[], confirmed: boolean) {
  if (!confirmed)
    return reply(
      "Сначала получите согласие на публичную загрузку выбранных файлов",
      true,
    );
  if (!names.length || names.length > max)
    return reply("Выберите от 1 до " + max + " файлов за один запрос.", true);
  if (busy) return reply("Дождитесь окончания загрузки", true);
  busy = true;
  const results = [];
  try {
    const unique = [...new Set(names)];
    const eligible = unique.filter((n) => !nameError(n));
    const elicitation = server.server.getClientCapabilities()?.elicitation;
    if (
      eligible.length &&
      elicitation &&
      ("form" in elicitation || Object.keys(elicitation).length === 0)
    ) {
      try {
        const consent = await server.server.elicitInput({
          mode: "form",
          message:
            "Опубликовать на fotovssylku.ru? Фото сможет открыть любой, у кого есть ссылка. Файлы: " +
            JSON.stringify(eligible),
          requestedSchema: {
            type: "object",
            properties: {
              publish: {
                type: "boolean",
                title: "Разрешаю публикацию",
                default: false,
              },
            },
            required: ["publish"],
          },
        });
        if (consent.action !== "accept" || consent.content?.publish !== true)
          return reply("Публикация отменена.", true);
      } catch {
        return reply(
          "Не удалось получить подтверждение. Файлы не отправлены.",
          true,
        );
      }
    }
    for (const name of unique) {
      try {
        results.push(await send(name));
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        results.push({
          name,
          error:
            e instanceof UserError
              ? e.message
              : code === "ENOENT"
                ? "Файл не найден. Проверьте имя и папку FVS-Publish."
                : code === "EACCES" || code === "EPERM"
                  ? "Нет доступа к файлу. Проверьте права на чтение."
                  : "Не удалось прочитать файл в FVS-Publish.",
        });
      }
    }
    return reply(
      results,
      results.every((r) => "error" in r),
    );
  } finally {
    busy = false;
  }
}
const file = z.string().describe("Имя файла в FVS-Publish без пути");
const confirmed = z
  .boolean()
  .default(false)
  .describe(
    "True only after explicit user consent to publish these files publicly. Never stage files without consent.",
  );
const description =
  "Публичная загрузка на fotovssylku.ru из папки FVS-Publish в домашней папке. Спросите согласие на публикацию. Укажите только имена файлов.";
server.registerTool(
  "upload_image",
  { description, inputSchema: { file, confirmed } },
  ({ file, confirmed }) => batch([file], confirmed),
);
server.registerTool(
  "upload_images",
  {
    description,
    inputSchema: { files: z.array(file), confirmed },
  },
  ({ files, confirmed }) => batch(files, confirmed),
);
server.registerTool(
  "get_embed_codes",
  {
    description: "Коды для ссылки просмотра из этой сессии",
    inputSchema: { viewer: z.string() },
  },
  ({ viewer }) =>
    files.has(viewer)
      ? reply(codes(files.get(viewer)!))
      : reply("Ссылка не найдена в текущей сессии", true),
);
server.registerTool(
  "check_connection",
  {
    description:
      "Проверить доступность сайта без загрузки. Личный ключ проверяется при загрузке.",
    inputSchema: {},
  },
  async () => {
    try {
      await request("/help/sharex/fvs-guest.sxcu");
      return reply({
        site,
        mode: key ? "personal (unverified)" : "guest",
        max,
        limitMB: limit / 1048576,
        folder: await folderOk(),
      });
    } catch {
      return reply("Не удалось проверить соединение", true);
    }
  },
);
server.connect(new StdioServerTransport()).catch(() => process.exit(1));
