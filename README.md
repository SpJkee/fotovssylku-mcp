# Фото в ссылку MCP · FVS MCP

Upload a screenshot from Codex and get a link for a bug report, README or support ticket. This local MCP server sends approved PNG, JPEG and WebP files to [fotovssylku.ru](https://fotovssylku.ru/mcp) over HTTPS. No API key is required for guest uploads.

**Uploads are public by link.** Remove sensitive information and metadata before sharing. Only put files you intend to publish in the upload folder. Keep tool approvals enabled. Clients with form elicitation ask for a second confirmation. Other clients rely on tool approval and the caller's `confirmed` flag.

## Quick start · Установка

1. Install Node.js 22+ and create `FVS-Publish` in your home directory. Put a non-sensitive `demo.png` in it.
2. Run the command below once, then restart Codex. [Upgrading an existing configuration](https://fotovssylku.ru/mcp).
3. Ask Codex to run `check_connection`. Check that `folder` is true.

```sh
codex mcp add fotovssylku -- npx -y https://fotovssylku.ru/download/fvs-mcp-0.1.2.tgz
```

> Publish only demo.png from FVS-Publish and return a Markdown link for my bug report.

For other stdio clients, use this configuration.

```json
{
  "mcpServers": {
    "fotovssylku": {
      "command": "npx",
      "args": ["-y", "https://fotovssylku.ru/download/fvs-mcp-0.1.2.tgz"]
    }
  }
}
```

| Tool | Purpose |
| --- | --- |
| `check_connection` | Check site availability, folder and configured mode. A personal key is verified on upload. |
| `upload_image` | Publish one file by name after approval. |
| `upload_images` | Publish a batch and inspect each result for errors. |
| `get_embed_codes` | Get Markdown, HTML and BBCode for a viewer URL from the current session. |

Guest uploads return viewer links (5 files per call, 20 MiB each). Pro adds profile uploads and direct image URLs (50 files per call, 100 MiB each). Set `FVS_API_KEY` in the server process environment for Pro. Never paste a key into prompts or version control.

## Как загрузить скриншот из Codex

Установите Node.js 22 или новее. Создайте папку `FVS-Publish` в домашней папке пользователя. Положите в нее скриншот без личных данных. Выполните команду установки выше, перезапустите Codex и попросите его проверить подключение.

> Проверь подключение через check_connection. Если папка доступна, опубликуй только demo.png и верни ссылку для отчета об ошибке.

**Файл сможет открыть любой, у кого есть ссылка.** Перед подтверждением проверьте имя файла. Бесплатно можно загрузить до 5 файлов по 20 МБ за вызов. С личным ключом тарифа «Про» файлы появятся в профиле. Вы получите прямые ссылки и сможете загружать до 50 файлов по 100 МБ за вызов.

Если соединение прервалось, проверьте результат перед повтором. Защита от дубликатов действует в рамках процесса и хранит до 500 записей.

[Подробная инструкция для Codex, Claude Code и Cursor](https://fotovssylku.ru/mcp)

## Development

Run `npm ci` and `npm test` on macOS or Linux. Tests use synthetic files. The optional command `node test.mjs --live` publishes a test image publicly.
