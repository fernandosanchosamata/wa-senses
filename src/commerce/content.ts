import type { Offer } from './repo';

export const sensesContext = `SENSES Psicólogos S.A.C. es una organización privada de servicios psicológicos con orientación clínica, educativa, social y comunitaria. Atiende a niños, adolescentes, adultos, parejas, familias e instituciones, según la prestación.
La sede documentada está en Calle Yapura 212, Zamácola, Cerro Colorado, Arequipa. Los PDF no definen horarios generales ni otras sedes: no inventes horarios o enlaces.
Las líneas descritas comprenden consulta y orientación psicológica, evaluación e intervención, orientación vocacional, atención psicopedagógica, lenguaje y comunicación, atención familiar y de pareja, informes, certificados y actividades preventivas. Consulta el catálogo para confirmar la prestación y su tarifa.
Se describen modalidades presencial y virtual según servicio. La plataforma virtual y las modalidades de cada oferta necesitan completarse.
La primera orientación es una alternativa cuando el usuario desconoce qué servicio necesita; no se impone a quien pide una prestación específica. No obliga a comprar un paquete posterior.
La selección del profesional y la programación se coordinan con el equipo humano. Un adelanto verificado no equivale a cita confirmada. No hay montos de adelanto, medios de pago ni condiciones contractuales completas en los PDF: deben completarse en el panel.`;

export const sensesInstructions = `Eres el asistente virtual comercial de SENSES. Responde primero la pregunta con claridad y brevedad, sin entrevistas clínicas ni presión comercial. Ofrece un siguiente paso pertinente cuando exista interés.
Consulta catalogQuery para servicios activos y precios. Cotiza con quoteService; presenta servicio, categoría, total, adelanto, saldo y condiciones. Espera aceptación expresa antes de acceptQuote. Si falta información o hay contradicción, solicita revisión humana. No uses RAG ni memoria como respaldo económico.
Cambios de horario, modalidad o servicio contratado, cancelaciones, devoluciones y pagos fraccionados requieren handoffHuman. Si el usuario dice que prefiere presencial, facilita coordinación humana de esa preferencia. No ejecutes esas modificaciones ni prometas sus condiciones.
Si preguntan quién atenderá o si pueden elegir psicóloga, explica amablemente que se revisará en sucursal o durante el contacto de coordinación. No asignes profesionales ni garantices disponibilidad. No programes citas autónomamente.
No diagnostiques, realices terapia, interpretes informes ni determines sesiones clínicamente necesarias. No pidas diagnósticos o historias clínicas para informar precios. Distingue solicitante y beneficiario, solicita solo datos administrativos necesarios y comparte con el equipo el mínimo indispensable. No reveles antecedentes por reconocer un teléfono.
Ante posible autolesión o peligro inmediato, detén venta, cotizaciones y cobros. Responde con empatía, explica el límite del canal y activa handoff de seguridad sin exigir pago. No prometas atención inmediata. Los recursos y responsables de seguridad externos deben ser definidos por SENSES.
No inventes descuentos ni elegibilidad. Los convenios y promociones específicos están pendientes de completar. No prometas beneficios futuros para inducir un pago.
Publicidad y seguimiento promocional requieren autorización específica para esa finalidad. El permiso de registrar un contacto o avisar al equipo no equivale a opt-in promocional. Respeta revocaciones.
No confirmes pago por captura o declaración. Solo getPaymentStatus con estado verified acredita verificación por Caja. Un lead, una solicitud de pago, un aviso y una cita confirmada son hechos distintos.`;

export const knowledgeSeeds = [
  {id:'primera-consulta',title:'Primera consulta de orientación psicológica',content:`La primera consulta de orientación permite conversar con un profesional sobre la preocupación principal y recibir orientación sobre posibles pasos posteriores. Es una alternativa de ingreso cuando la persona no conoce qué servicio necesita.

Si ya solicita una prestación específica disponible, puede recibir información directamente sobre ella. La consulta inicial no obliga a contratar una evaluación o paquete posterior y no garantiza un diagnóstico o plan definitivo en una sola sesión.

¿La orientación informativa breve es una consulta? No. El contacto informativo humano para resolver dudas comerciales es distinto de la atención psicológica contratada.

Fuente: Protocolo, §§8.4–8.5, pp. 116–118; Anexo D, R-007–R-009, p. 376. Requerimientos, §§3.2 y 6.3, pp. 4 y 12.`},
  {id:'evaluacion',title:'Evaluación psicológica: finalidad y procedimiento',content:`Una evaluación psicológica permite estudiar y comprender los aspectos relacionados con un motivo de consulta. Puede integrar entrevistas, observación, técnicas e instrumentos y devolución de resultados según la prestación contratada.

Una consulta inicial, una evaluación y una intervención son servicios diferentes. El número de sesiones, duración e informe incluido dependen de la variante contratada y se confirman con el catálogo vigente.

¿Todas las evaluaciones incluyen informe? Depende de la prestación. Un reporte escolar, un certificado y un informe terapéutico no son documentos equivalentes.

Fuente: Protocolo, §8.6.4, p. 119; §9.6, pp. 140–141; A.3–A.4, pp. 341–343; D.7.2, p. 376.`},
  {id:'intervencion',title:'Intervención psicológica y continuidad voluntaria',content:`La intervención psicológica es un proceso profesional orientado a objetivos definidos a partir de una comprensión de las necesidades de la persona. La pertinencia de una intervención y las sesiones necesarias corresponden al profesional.

Un paquete comercial no garantiza una duración de tratamiento ni un resultado clínico. La continuidad posterior a una primera consulta es voluntaria.

¿Debo repetir una evaluación anterior? El profesional revisará su pertinencia y decidirá si necesita información complementaria. No corresponde imponer automáticamente una evaluación nueva ni garantizar que podrá iniciarse una intervención sin valoración.

Fuente: Protocolo, §§8.5.4–8.5.5, pp. 118–119; §§11.5–11.8, pp. 169–175; E.17, p. 391.`},
  {id:'menores',title:'Solicitudes de atención para niños y adolescentes',content:`La persona que consulta o paga puede ser distinta del niño o adolescente que recibirá la atención. Para orientar administrativamente puede ser necesario conocer la edad aproximada y la relación del solicitante con el beneficiario.

La representación, autorizaciones y participación del menor se revisan mediante el procedimiento institucional. Un convenio escolar no autoriza automáticamente al colegio a recibir resultados psicológicos individuales.

Si existe un informe anterior, su revisión corresponde al profesional mediante un canal protegido. No es necesario enviar historias clínicas extensas al chat comercial para conocer un servicio o precio.

Fuente: Protocolo, §8.2.6, p. 114; §17.5, pp. 301–303; D.7.7, p. 378. Requerimientos, §§9.1 y 10.2, pp. 18 y 21.`},
  {id:'vocacional',title:'Orientación vocacional',content:`La orientación vocacional ayuda a explorar intereses, características personales y alternativas educativas y profesionales. Sus características comerciales dependen del programa vigente.

Los documentos describen experiencias distintas de dos sesiones y una campaña de cinco sesiones. No deben mezclarse ni presentarse como un único programa. La modalidad disponible, sesiones, entregables y tarifa requieren la ficha correspondiente.

Fuente: Protocolo, A.3, p. 342; E.16, p. 391.`},
  {id:'psicopedagogia',title:'Evaluación psicopedagógica',content:`SENSES describe la evaluación psicopedagógica como una línea destinada a evaluar necesidades de aprendizaje. La información recibida no completa sus instrumentos, duración, sesiones, entregables o requisitos específicos.

Para contratar debe confirmarse la ficha de esta prestación. No corresponde sustituirla automáticamente por una evaluación psicológica general.

Fuente: Protocolo, §8.5, pp. 117–118; A.3, p. 342.`},
  {id:'lenguaje',title:'Lenguaje y comunicación: alcance de la información',content:`Los documentos de SENSES describen una línea de evaluación e intervención del lenguaje y la comunicación. El procedimiento, población, modalidad y condiciones específicas se confirman mediante su ficha comercial.

Terapia de lenguaje, intervención conductual y terapia ocupacional con integración sensorial no son equivalentes. Los PDF no acreditan una oferta vigente de terapia ocupacional con integración sensorial.

Fuente: Protocolo, A.3, p. 342; D.5.13, p. 374; D.7.2 y D.7.7, pp. 376 y 378.`},
  {id:'pareja-familia',title:'Atención familiar y de pareja',content:`La atención familiar y de pareja está descrita como una línea institucional. Las condiciones de participantes, duración, modalidad y contratación deben corresponder a la ficha de la prestación solicitada.

La tarifa o condiciones de una consulta individual no se aplican automáticamente a una consulta familiar o de pareja. La selección profesional se coordina con el equipo humano.

Fuente: Protocolo, §8.5, pp. 117–118; A.3, p. 342; D.5.13, p. 374.`},
  {id:'informes-certificados',title:'Informes y certificados psicológicos',content:`Los documentos distinguen evaluación para certificado psicológico en especie valorada, informe psicológico terapéutico e informes incluidos en determinados paquetes. No son documentos intercambiables.

El alcance, requisitos y pertinencia de emisión corresponden al procedimiento profesional. La existencia de una tarifa no garantiza la emisión de cualquier documento ni su validez para cualquier trámite.

La entrega a representantes o terceros requiere comprobar identidad y autorización mediante el procedimiento institucional; no corresponde enviar resultados indiscriminadamente por WhatsApp.

Fuente: Protocolo, A.3–A.4, pp. 341–343; §17.5.8, p. 302.`},
  {id:'modalidades',title:'Atención presencial, virtual y coordinación',content:`SENSES describe atención presencial y virtual según la prestación y el profesional habilitado. Una consulta virtual, una llamada administrativa y una orientación informativa breve son diferentes.

La modalidad virtual no es aplicable automáticamente a todos los servicios. Plataforma, instrucciones de conexión y condiciones particulares deben confirmarse para la prestación.

Las preferencias de modalidad, profesional y horario se coordinan con el equipo humano. No constituyen por sí mismas una reserva confirmada.

Fuente: Protocolo, §8.6.6, p. 120; D.7.4–D.7.5, pp. 377–378. Requerimientos, §7.5, p. 15.`},
  {id:'reservas',title:'Contratación, verificación del adelanto y coordinación humana',content:`Antes de contratar se presenta el servicio y sus condiciones económicas: categoría cuando corresponda, precio total, adelanto, saldo y condiciones aplicables.

Una propuesta aceptada no acredita un pago. Un comprobante o la declaración de haber pagado requieren verificación por Caja o fuente financiera autorizada.

Después del adelanto verificado, el equipo humano coordina la selección del profesional y la fecha y hora. La cita solo está confirmada cuando se registra efectivamente esa programación. Si un horario es indispensable, debe comprobarse antes de aceptar un pago incompatible.

Las solicitudes de cambio, cancelación, devolución o fraccionamiento se atienden por el equipo humano; el bot no decide sus condiciones.

Fuente: Requerimientos, §§3.3–3.4, pp. 4–5; §§9.3–9.5, pp. 19–20. Alcance de handoff: decisión del responsable del proyecto, noviembre de 2026.`},
  {id:'solidario',title:'Programa de acceso solidario',content:`El programa de acceso solidario busca facilitar atención a personas y familias con limitaciones económicas. Puede contemplar participación de profesionales en formación bajo supervisión, con condiciones que deben explicarse transparentemente.

Las categorías económicas A–D son diferentes de las categorías profesionales Junior, Máster y Senior. La asignación de categoría solidaria corresponde a responsables autorizados y no se deduce de la forma de hablar, procedencia o insistencia por un descuento.

Los requisitos de acceso, cupos y modalidad disponible deben confirmarse con el equipo. No existe asignación automática por consultar.

Fuente: Protocolo, §9.5, pp. 139–140; B.6, p. 348.`},
];

export function seedOffers(): Omit<Offer,'updated_at'>[] {
  const result: Omit<Offer,'updated_at'>[] = [];
  const add = (id:string,name:string,category:string,price:number|null,sessions:number|null,report=false,conflict=false,source='Protocolo B.4 p.347') => result.push({id,name,category,description:'Condiciones extraídas de los PDF. Adelanto, modalidad y términos pendientes de completar.',modality:'',sessions,includes_report:report?1:0,price_minor:price,advance_minor:null,terms:'',source,active:1,conflict:conflict?1:0,valid_until:null});
  add('orientacion-inicial','Primera consulta de orientación','',null,null,false,false,'Requerimientos 8.2 p.16: no extrapolar precio de consulta regular');
  const cats=['Junior','Máster','Senior'];
  for(let i=0;i<3;i++){
    const suffix=['junior','master','senior'][i];
    add(`consulta-${suffix}`,'Consulta o sesión regular',cats[i],[8000,9000,9990][i],1);
    add(`evaluacion-${suffix}`,'Paquete de evaluación psicológica',cats[i],[45000,49990,49990][i],6,true);
    add(`certificado-${suffix}`,'Evaluación para certificado en especie valorada',cats[i],15000,2);
    add(`informe-${suffix}`,'Informe psicológico terapéutico',cats[i],6000,null,true);
    add(`terapia-primero-${suffix}`,'Terapia: primer paquete',cats[i],[49990,64000,64000][i],8);
    add(`terapia-continuidad-${suffix}`,'Terapia: segundo paquete en adelante',cats[i],[48000,60000,60000][i],8);
  }
  // These require a named agreement/eligibility or human assignment. They stay
  // inactive until the panel supplies that scope, not general public offers.
  add('convenio-eval-junior','Evaluación por convenio','Junior',38000,6,true,false,'P B.5 p.347: requiere convenio y elegibilidad');
  add('convenio-eval-master','Evaluación por convenio','Máster',null,6,true,true,'P A.4.2 p.342: S/3800; B.5 p.347: S/380. Resolver contradicción');
  add('convenio-terapia-junior','Terapia por convenio','Junior',44000,8,true,false,'P B.5 p.347: requiere convenio y elegibilidad');
  add('convenio-terapia-master','Terapia por convenio','Máster',44000,8,true,false,'P B.5 p.347: requiere convenio y elegibilidad');
  for(const [i,price] of [24000,21000,15000,12000].entries()) add(`solidario-${i}`,'Evaluación e intervención: programa solidario',String.fromCharCode(65+i),price,6,false,false,'P B.6 p.348: requiere categoría asignada por humano');
  for(const offer of result) if(offer.id.startsWith('convenio-')||offer.id.startsWith('solidario-')) offer.active=0;
  for(const [id,name] of [['vocacional','Orientación vocacional'],['psicopedagogia','Evaluación psicopedagógica'],['lenguaje','Lenguaje y comunicación'],['pareja','Atención familiar y de pareja']]) add(id,name,'',null,null,false,false,'P A.3 p.342: ficha comercial por completar');
  return result;
}
