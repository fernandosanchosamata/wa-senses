import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

const generateObjectMock = vi.hoisted(() => vi.fn());

vi.mock('ai', () => ({
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}));

vi.mock('../../src/llm/provider', () => ({
  createModel: () => ({ model: {}, modelId: 'test-model' }),
  llmCredentialValues: () => [],
}));

import { createTestMiniflare } from '../helpers/miniflareSetup';
import { Db } from '../../src/db/client';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { understandConversation } from '../../src/commerce/understanding';
import { advice, firstAttentionStep } from '../../src/commerce/advice';
import type { Env } from '../../src/env';

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let env: Env;
let db: Db;
let conv: string;
let messageId: string;

beforeAll(async () => {
  mf = await createTestMiniflare();
  env = {
    DB: await mf.getD1Database('DB'),
    BOT_NAME: 'Asistente',
    BUSINESS_NAME: 'Senses',
    BOT_TIER: 'pro',
    BOT_LANGUAGE: 'es',
    BUFFER_SECONDS: '8',
  } as unknown as Env;
  db = new Db(env.DB);
});

afterAll(async () => {
  await mf.dispose();
});

beforeEach(async () => {
  generateObjectMock.mockReset();
  for (const table of ['messages', 'conversations']) await db.run(`DELETE FROM ${table}`);
  conv = (await new ConversationsRepo(db).getOrCreate('zernio', 'understanding-test', 'Prueba')).id;
});

function interpretation(overrides: Record<string, unknown>) {
  return {
    object: {
      intent: 'answer',
      answeredField: 'none',
      clarification: null,
      pendingQuestion: null,
      action: {
        kind: 'none',
        targetId: null,
        query: null,
        evidence: '',
        confidence: 'high',
      },
      facts: [],
      ...overrides,
    },
    usage: { inputTokens: 1, outputTokens: 1 },
  };
}

describe('Interpretación — validación semántica de la evidencia', () => {
  it('retiene edad y paciente al responder con un pronombre aunque falten datos del modelo',async()=>{
    const messages=new MessagesRepo(db);
    await messages.append(conv,'user','Mi hijo de 8 años tiene problemas en el colegio');
    generateObjectMock.mockResolvedValue(interpretation({intent:'care_request',facts:[]}));
    const initial=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(initial.state).toMatchObject({patientSubject:'hijo',age:8});
    await messages.append(conv,'assistant','¿Ya recibió atención en SENSES o es su primera consulta?');
    const answer='Es para él, es la primera vez que va a terapia';
    const id=await messages.append(conv,'user',answer);
    generateObjectMock.mockResolvedValue(interpretation({intent:'answer',facts:[
      {field:'patientSubject',value:'other',messageId:id,evidence:answer,confidence:'high'},
    ]}));
    const next=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(next.state).toMatchObject({patientSubject:'hijo',visit:'new',age:8});
    expect(next.understanding?.answeredField).toBe('visit');
  });

  it('reiniciar la consulta no cambia al hijo por el remitente ni borra su visita',async()=>{
    const messages=new MessagesRepo(db);
    const turn=async(text:string,subject:string,visit:string)=>{
      const id=await messages.append(conv,'user',text);
      generateObjectMock.mockResolvedValue(interpretation({intent:'care_request',facts:[
        {field:'patientSubject',value:subject,messageId:id,evidence:text,confidence:'high'},
        {field:'visit',value:visit,messageId:id,evidence:text,confidence:'high'},
      ]}));
      return understandConversation(env,db,conv,await advice(db,conv),{});
    };
    await turn('Mi hijo ya recibió atención en SENSES','hijo','returning');
    const next=await turn('queiro empexar de nuevo con la primera consulta','self','new');
    expect(next.state).toMatchObject({patientSubject:'hijo',visit:'returning'});
  });

  it.each(["Mar\u00eda quiero una cita para control de ira", "Me llamo Ana", "Mario, consulta por control de ira"].flatMap(text=>["self","other"].map(value=>({text,value}))))("no deduce $value a partir de $text", async ({text,value})=>{
    const id=await new MessagesRepo(db).append(conv,"user",text);
    generateObjectMock.mockResolvedValue(interpretation({ intent:"care_request", facts:[
      {field:"patientSubject", value, evidence:text, messageId:id, confidence:"high"},
    ] }));
    const result=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(result.understanding?.facts.patientSubject).toBeUndefined();
    expect(result.meta?.rejected).toContainEqual({field:"patientSubject",reason:"contact_is_not_patient_evidence"});
  });
  it.each([
    '¿Te gustaría saber algo más o prefieres que avancemos con la reserva del espacio?',
    '¿Tienes alguna duda o deseas continuar con la contratación?',
    '¿Quieres revisar la anterior o prefieres continuar con la última propuesta?',
  ])('un sí no elige entre alternativas aunque el modelo pida pagar (%s)',async question=>{
    const messages=new MessagesRepo(db);
    await messages.append(conv,'assistant',question,{createdAt:Date.now()-1000});
    await messages.append(conv,'user','Sí');
    generateObjectMock.mockResolvedValue(interpretation({
      intent:'payment_request',answeredField:'payment',
      action:{kind:'request_payment',targetId:'q',query:null,evidence:'Sí',confidence:'high'},
    }));
    const result=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(result.understanding).toMatchObject({intent:'ambiguous',answeredField:'none',clarification:'¿Qué opción prefieres?',action:{kind:'none',targetId:null}});
  });

  it.each(['El usuario respondió que sí.', '¿'+'a'.repeat(250)+'?', '¿Qué quiere el usuario?'])('descarta aclaraciones internas o largas sin perder la interpretación (%#)',async clarification=>{
    await new MessagesRepo(db).append(conv,'user','Sí');
    generateObjectMock.mockResolvedValue(interpretation({intent:'ambiguous',clarification}));
    const result=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(result.understanding).toMatchObject({intent:'ambiguous',clarification:null});
  });
  it.each([[undefined, 15_000], [300_000, 300_000]] as const)(
    'usa el plazo del intérprete %s sin cambiar el predeterminado',
    async (override, expected) => {
      await new MessagesRepo(db).append(conv, 'user', '¿Atienden los sábados?');
      generateObjectMock.mockResolvedValue(interpretation({}));
      const timer = vi.spyOn(AbortSignal, 'timeout');
      try {
        await understandConversation(env, db, conv, await advice(db, conv), {}, override);
        expect(timer).toHaveBeenCalledWith(expected);
        expect(generateObjectMock).toHaveBeenCalledOnce();
      } finally {
        timer.mockRestore();
      }
    },
  );

  it.each([
    ['Soy Luis, mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo','new',undefined],
    ['Me atendí en otro centro','new',undefined],
    ['Me atendí en otro centro','returning',undefined],
    ['Es mi primera consulta en SENSES','new','new'],
    ['Ya me atendí en SENSES','returning','returning'],
  ])('interpreta la visita en función del centro (%s, %s)',async (text,value,expected)=>{
    const id=await new MessagesRepo(db).append(conv,'user',text);
    generateObjectMock.mockResolvedValue(interpretation({facts:[
      {field:'visit',value,messageId:id,evidence:text,confidence:'high'},
    ]}));
    const result=await understandConversation(env,db,conv,await advice(db,conv),{});
    expect(result.understanding).toBeDefined();
    expect(result.state.visit).toBe(expected);
  });

  it('descarta una objeción de precio que el mensaje no respalda', async () => {
    messageId = await new MessagesRepo(db).append(conv, 'user', 'Si');
    generateObjectMock.mockResolvedValue(
      interpretation({
        facts: [
          {
            field: 'priceConcern',
            value: 'explicit',
            messageId,
            evidence: 'Si',
            confidence: 'high',
          },
        ],
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.facts.priceConcern).toBeUndefined();
    expect(result.state.priceConcern).toBeUndefined();
    expect(result.state.juniorRequested).toBeUndefined();
  });

  it('acepta una objeción de precio respaldada por el mensaje', async () => {
    messageId = await new MessagesRepo(db).append(conv, 'user', 'Me parece caro');
    generateObjectMock.mockResolvedValue(
      interpretation({
        facts: [
          {
            field: 'priceConcern',
            value: 'explicit',
            messageId,
            evidence: 'Me parece caro',
            confidence: 'high',
          },
        ],
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.facts.priceConcern?.value).toBe('explicit');
    expect(result.state.priceConcern).toBe('explicit');
    expect(result.state.juniorRequested).toBe(true);
  });

  it('no convierte una pregunta concreta en la pregunta fija de aclaración', async () => {
    const text = '¿Qué me van a preguntar?';
    messageId = await new MessagesRepo(db).append(conv, 'user', text);
    generateObjectMock.mockResolvedValue(
      interpretation({
        intent: 'other',
        action: {
          kind: 'ask_doubt',
          targetId: null,
          query: null,
          evidence: text,
          confidence: 'high',
        },
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.action?.kind).toBe('none');
  });

  it('entiende «Siii» como confirmación del destinatario aunque el modelo no devuelva el hecho', async () => {
    const messages = new MessagesRepo(db);
    await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
    messageId = await messages.append(conv, 'user', 'Siii');
    generateObjectMock.mockResolvedValue(interpretation({ intent: 'other' }));

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.state.patientSubject).toBe('self');
    expect(result.understanding?.answeredField).toBe('recipient');
  });

  it('entiende la respuesta a la pregunta reformulada y respeta un «no»', async () => {
    const messages = new MessagesRepo(db);
    await messages.append(conv, 'assistant', 'Para confirmar: ¿la atención es para ti o para otra persona? 😊');
    messageId = await messages.append(conv, 'user', 'No, es para otra persona');
    generateObjectMock.mockResolvedValue(interpretation({ intent: 'other' }));

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.state.patientSubject).toBe('other');
  });

  it('conserva la atención externa y responde el precio sin repetir la pregunta de visitas', async () => {
    const messages = new MessagesRepo(db);
    const firstText = 'Me atendí en otro centro y quiero retomar terapia para mí';
    await messages.append(conv, 'user', firstText);
    generateObjectMock.mockResolvedValue(interpretation({
      intent: 'care_request',
      facts: [],
      action: { kind: 'none', targetId: null, query: null, evidence: firstText, confidence: 'high' },
    }));
    const first = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(first.state).toMatchObject({ patientSubject: 'self', externalCare: true });
    expect(first.state.visit).toBeUndefined();

    await messages.append(conv, 'assistant', '¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊');
    const price = '¿Cuánto cuesta?';
    await messages.append(conv, 'user', price);
    generateObjectMock.mockResolvedValue(interpretation({
      intent: 'information',
      facts: [],
      action: { kind: 'none', targetId: null, query: null, evidence: price, confidence: 'high' },
    }));
    const second = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(second.state.externalCare).toBe(true);
    const step = await firstAttentionStep(db, conv, price, second.state, second.understanding);
    expect(step).toEqual({ query: 'consulta sesion regular senior', reason: 'external_price_inquiry' });
  });

  it('descarta visitas y especialización propuestas por el intérprete sin respaldo en una pregunta de precio', async () => {
    const text = '¿Cuánto cuesta?';
    const id = await new MessagesRepo(db).append(conv, 'user', text);
    generateObjectMock.mockResolvedValue(interpretation({
      intent: 'information',
      facts: [
        { field: 'visit', value: 'new', messageId: id, evidence: text, confidence: 'high' },
        { field: 'specializationRequested', value: 'true', messageId: id, evidence: text, confidence: 'high' },
      ],
    }));
    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.state.visit).toBeUndefined();
    expect(result.state.specializationRequested).toBeUndefined();
    expect(result.meta?.rejected).toContainEqual(expect.objectContaining({ field: 'visit' }));
    expect(result.meta?.rejected).toContainEqual(expect.objectContaining({ field: 'specializationRequested', reason: 'missing_specialization_evidence' }));
  });
});
