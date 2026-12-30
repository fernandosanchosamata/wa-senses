import { describe, expect, it } from "vitest";
import { careContext, careQuestion } from "../../src/commerce/care-context";
import { commercialToolReply } from "../../src/commerce/replies";

const user=(content:string,id="1")=>({id,role:"user",content});

describe("Acompañamiento inicial de SENSES",()=>{
  it("reconoce el motivo del contacto sin confundirlo con el hijo",()=>{
    const context=careContext([user("Luz, mi hijo tiene dificultades en el colegio")]);
    expect(context).toEqual({contact:"Luz",topic:"school"});
    expect(careQuestion("¿Primera vez?","visit_missing",context,"hijo")).toContain("tu hijo");
    expect(careQuestion("¿Primera vez?","visit_missing",context,"self")).toBe("¿Primera vez?");
  });
  it("ignora nombres del bot, saludos y temas del paciente anterior",()=>{
    const rows=[user("Mario, consulta por control de ira"),user("Ahora es para mi hija","2")];
    expect(careContext(rows,"2")).toEqual({});
    expect(careContext(rows,"missing")).toEqual({});
    expect(careContext([{...rows[0],role:"assistant"}])).toEqual({});
    expect(careContext([user("Hola, consulta por control de ira")]).contact).toBeUndefined();
    expect(careContext([user("Me llamo José")]).contact).toBe("José");
  });
  it("solo relaciona el enojo con el paciente confirmado y mantiene la tarifa",()=>{
    const quote={name:"Consulta o sesión regular",priceMinor:9000,advanceMinor:5000,balanceMinor:4000,modality:"Presencial"};
    const reply=(patientSubject:string)=>commercialToolReply("quoteService",quote,{topic:"anger",patientSubject,firstAttention:true,visit:"new"});
    expect(reply("self")).toMatch(/enojo[\s\S]*90\.00[\s\S]*50\.00/);
    expect(reply("hijo")).not.toContain("enojo");
  });
});
