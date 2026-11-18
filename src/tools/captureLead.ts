import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { LeadsRepo } from "../db/leads";
import { ContactCollectionRepo } from "../contacts/repo";
import { saveConfirmedContact } from "../contacts/turn";
import { commercialHandoff } from "../notifications/commercial";

export function captureLeadTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Registra un interesado en D1 con datos confirmados. En la recopilación gestionada y autorizada, reutiliza el ticket comercial y solicita el aviso configurado. Comprueba accepted y outcomes: guardar un lead no confirma envío ni lectura. No prometas exportaciones externas.",
    inputSchema: z.object({
      name: z.string().optional().describe("Nombre del cliente"),
      contact: z.string().optional().describe("Teléfono o email"),
      intent: z.string().describe("Qué quiere el cliente, en 1-2 frases"),
      notes: z.string().optional(),
    }),
    execute: async ({ name, contact, intent, notes }) => {
      const convId = getConversationId();
      if (convId) {
        const collection = await new ContactCollectionRepo(new Db(env.DB)).get(convId);
        if (collection.managed || collection.mode !== "idle") {
          if (collection.mode !== "ready" || !collection.consent) return { error: "contact_details_pending", message: "El controlador debe completar y confirmar los datos pendientes; no pidas todos de nuevo." };
          const leadId = collection.leadSaved && collection.leadId ? collection.leadId : await saveConfirmedContact(env, convId, "", collection);
          if (collection.consentVersion === 2) {
            try { return { leadId, ...(await commercialHandoff(env,convId,leadId)), message:"Interés registrado. Revisa accepted y outcomes antes de confirmar el aviso." }; }
            catch { return { leadId, accepted:false, message:"Interés registrado; no se pudo confirmar el aviso." }; }
          }
          return { leadId, accepted:false, message: "Interés registrado; falta autorización para avisar al equipo." };
        }
      }
      const leads = new LeadsRepo(new Db(env.DB));
      const leadId = await leads.create({
        conversationId: convId,
        name,
        contact,
        channelUserId: null,
        intent,
        notes,
      });

      // Optional external export — Pro-tier feature, skipped if no creds
      // (Implementation deferred to Task 7.4 — adds Google Sheets export)

      return { leadId, message: "Lead capturado." };
    },
  });
}
