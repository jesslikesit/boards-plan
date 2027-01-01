const MAX_BYTES = 256 * 1024;
const CODE_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function reply(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function readPayload(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing body");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new RangeError("Progress is too large");
    }
    text += decoder.decode(value, { stream: true });
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readProgress(database) {
  const query = database.prepare("SELECT revision, progress FROM board_progress WHERE id = 1");
  try {
    return await query.first();
  } catch (error) {
    if (!String(error).includes("no such table: board_progress")) throw error;
    await database.prepare(`
      CREATE TABLE IF NOT EXISTS board_progress (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision INTEGER NOT NULL,
        progress TEXT NOT NULL
      )
    `).run();
    return query.first();
  }
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "PUT") {
    return reply({ error: "Method not allowed." }, 405);
  }
  const secret = env.BOARDS_SYNC_CODE;
  if (!env.PROGRESS_DB) {
    return reply({ error: "Connect the PROGRESS_DB database in Cloudflare Pages and redeploy." }, 503);
  }
  if (!CODE_PATTERN.test(secret ?? "")) {
    return reply({ error: "Set BOARDS_SYNC_CODE in Cloudflare Pages to 32–128 letters, numbers, hyphens or underscores and redeploy." }, 503);
  }
  const code = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
  if (!code) return reply({ error: "Enter your sync code." }, 401);
  const encoder = new TextEncoder();
  const [expected, received] = await Promise.all([secret, code].map(
    value => crypto.subtle.digest("SHA-256", encoder.encode(value)),
  ));
  if (!crypto.subtle.timingSafeEqual(expected, received)) {
    return reply({ error: "That sync code is incorrect." }, 401);
  }

  try {
    if (request.method === "GET") {
      const row = await readProgress(env.PROGRESS_DB);
      return reply(row ? { revision: row.revision, progress: JSON.parse(row.progress) }
        : { revision: 0, progress: null });
    }

    let payload;
    try {
      payload = await readPayload(request);
    } catch (error) {
      if (error instanceof RangeError) return reply({ error: "The progress log is too large to sync." }, 413);
      return reply({ error: "Could not read the progress log." }, 400);
    }

    const { revision, progress } = payload ?? {};
    if (!Number.isSafeInteger(revision) || revision < 0 || !isRecord(progress)
      || !Number.isInteger(progress.version) || !isRecord(progress.settings)
      || !isRecord(progress.days) || !isRecord(progress.flags)
      || !Array.isArray(progress.notes) || !Array.isArray(progress.preCompleted)) {
      return reply({ error: "Invalid progress log." }, 400);
    }

    // Only push changes based on the version this device has read.
    const result = revision === 0
      ? await env.PROGRESS_DB.prepare(
        "INSERT INTO board_progress (id, revision, progress) VALUES (1, 1, ?) ON CONFLICT (id) DO NOTHING",
      ).bind(JSON.stringify(progress)).run()
      : await env.PROGRESS_DB.prepare(
        "UPDATE board_progress SET revision = revision + 1, progress = ? WHERE id = 1 AND revision = ?",
      ).bind(JSON.stringify(progress), revision).run();

    return result.meta.changes === 1 ? reply({ revision: revision + 1 })
      : reply({ error: "Progress changed on another device." }, 409);
  } catch {
    return reply({ error: "Sync is temporarily unavailable." }, 503);
  }
}
