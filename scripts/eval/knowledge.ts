// Controlled snapshots for isolated evals only. The Saturday schedule is fictional.
const sources = {
  saturday: {
    id: "synthetic/saturday-v1",
    text: "En este escenario de prueba hay atención los sábados de 9 a 12. No implica cupos disponibles.",
    reply: "Sí, los sábados atendemos de 9 a 12. El equipo confirma los cupos.",
  },
  modality: {
    id: "SENSES_OFFERS/consulta-senior-v1",
    text: "La consulta regular del catálogo de pruebas es presencial.",
    reply: "Sí, la consulta regular es presencial.",
  },
  first: {
    id: "primera-consulta.txt#3-v1",
    text: "En la primera consulta se conversa sobre el motivo de consulta, antecedentes relevantes y necesidades.",
    reply: "Te preguntarán por el motivo de consulta y los antecedentes relevantes para orientarte.",
  },
};
export type Topic = keyof typeof sources;
export const unknownReply = "No tengo información confirmada sobre esa consulta. El equipo puede orientarte.";

export interface JudgeEvidence {
  callbackPolicy?: string;
  status: "found" | "not_found" | "not_used";
  documents: Array<{id:string; text:string}>;
  catalog: Array<{key:string; name:string; modality:string; description:string; sessions?:number|null; priceMinor?:number|null; advanceMinor?:number|null; audiences?:string; ageMin?:number|null; ageMax?:number|null}>;
}

export function evidence(topic: Topic, query: string, missing = false) {
  const source = sources[topic];
  const results = missing ? [] : [{ id: source.id, text: source.text }];
  const result = { status: missing ? "not_found" : "found", results };
  return {
    sourceId: results[0]?.id ?? null,
    reply: missing ? unknownReply : source.reply,
    knowledge: {
      query, result,
      system: "Fuentes para esta consulta. Si faltan datos, reconoce que no puedes confirmarlos. " +
        "No prometas disponibilidad. " + JSON.stringify(result),
    },
  };
}
