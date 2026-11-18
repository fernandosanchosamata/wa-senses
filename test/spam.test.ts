import { describe, it, expect, beforeEach } from "vitest";
import { createTestMiniflare } from "./helpers/miniflareSetup";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { normalizeForSpam, assessRepeatSpam, SPAM_WINDOW_MS, SPAM_ESCALATION_WINDOW_MS, isOverDailyCap, DAILY_TURN_CAP, DAILY_CAP_MESSAGE, type RepeatSpamState } from "../src/spam";

let db: Db;
let convId: string;

async function addUserMsg(content: string, createdAt: number) {
  await db.run(
    `INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)`,
    [crypto.randomUUID(), convId, content, createdAt],
  );
}

beforeEach(async () => {
  const mf = await createTestMiniflare();
  const d1 = await mf.getD1Database("DB");
  db = new Db(d1 as any);
  const conv = await new ConversationsRepo(db).getOrCreate("telegram", "spam-test");
  convId = conv.id;
});

describe("normalizeForSpam", () => {
  it("quita acentos, espacios extra y mayúsculas", () => {
    expect(normalizeForSpam("  ¿CUÁNTO   Cuesta? ")).toBe("¿cuanto cuesta?");
    expect(normalizeForSpam("Órale\n\nsí")).toBe("orale si");
  });
});

describe("assessRepeatSpam", () => {
  function burst(at: number, previous?: RepeatSpamState) {
    const first = assessRepeatSpam(previous, "Hola", at);
    const second = assessRepeatSpam(first.state, "HOLA", at + 1000);
    return assessRepeatSpam(second.state, " hola ", at + 2000);
  }

  it("third incoming repetition within 60 seconds pauses for one minute", () => {
    expect(burst(1000).pauseMs).toBe(60_000);
  });

  it("isolated repetitions and different messages are accepted", () => {
    const first = assessRepeatSpam(undefined, "hola", 1000);
    const second = assessRepeatSpam(first.state, "hola", 2000);
    expect(second.pauseMs).toBe(0);
    expect(assessRepeatSpam(second.state, "hola!", 3000).pauseMs).toBe(0);
  });

  it("excludes repetitions at or beyond the 60-second boundary", () => {
    const first = assessRepeatSpam(undefined, "hola", 1000);
    const second = assessRepeatSpam(first.state, "hola", 2000);
    expect(assessRepeatSpam(second.state, "hola", 1000 + SPAM_WINDOW_MS).pauseMs).toBe(0);
    expect(assessRepeatSpam(second.state, "hola", 1000 + 24 * 3600_000).pauseMs).toBe(0);
  });

  it("escalates only separate bursts to 5 and 60 minutes", () => {
    const first = burst(1000);
    const second = burst(70_000, first.state);
    const third = burst(400_000, second.state);
    expect(first.state.recent).toEqual([]);
    expect(second.pauseMs).toBe(5 * 60_000);
    expect(third.pauseMs).toBe(60 * 60_000);
  });

  it("resets the severity after 30 minutes without an incident", () => {
    const first = burst(1000);
    const reset = burst(first.state.lastStrikeAt + SPAM_ESCALATION_WINDOW_MS, first.state);
    expect(reset.state.strikes).toBe(1);
    expect(reset.pauseMs).toBe(60_000);
  });

  it("one-character messages do not trigger repeat detection", () => {
    let state: RepeatSpamState | undefined;
    for (let i = 0; i < 5; i++) {
      const result = assessRepeatSpam(state, "k", i * 1000);
      expect(result.pauseMs).toBe(0);
      state = result.state;
    }
  });
});

describe("isOverDailyCap (backstop ChatGPT gratis)", () => {
  const NOW = 1_800_000_000_000;

  it("bajo el tope no pasa nada, al llegar al tope se activa", async () => {
    for (let i = 0; i < DAILY_TURN_CAP - 1; i++) {
      await addUserMsg(`pregunta ${i}`, NOW - i * 60_000);
    }
    expect(await isOverDailyCap(db, convId, NOW)).toBe(false);

    await addUserMsg("una mas", NOW - 1000);
    expect(await isOverDailyCap(db, convId, NOW)).toBe(true);
  });

  it("solo cuenta las últimas 24h y solo mensajes de usuario", async () => {
    // 50 turnos pero de hace 2 días → no cuenta.
    for (let i = 0; i < DAILY_TURN_CAP; i++) {
      await addUserMsg(`vieja ${i}`, NOW - 48 * 3600_000 - i * 1000);
    }
    expect(await isOverDailyCap(db, convId, NOW)).toBe(false);

    // Mensajes del bot no cuentan para el tope.
    for (let i = 0; i < DAILY_TURN_CAP; i++) {
      await db.run(
        `INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)`,
        [crypto.randomUUID(), convId, `respuesta ${i}`, NOW - i * 1000],
      );
    }
    expect(await isOverDailyCap(db, convId, NOW)).toBe(false);
  });

  it("la despedida es amable, genérica y sin em/en-dashes", () => {
    expect(DAILY_CAP_MESSAGE.length).toBeGreaterThan(0);
    expect(DAILY_CAP_MESSAGE).not.toMatch(/[—–]/);
  });
});
