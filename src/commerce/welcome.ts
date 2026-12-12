/** Only standalone greetings use the fixed welcome; messages containing a request continue normally. */
export function welcomeForGreeting(text:string):string|null {
  const greeting=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^a-z\s]/g,' ').replace(/\s+/g,' ').trim();
  const onlyGreetings = /^(?:hola+|holi|buen(?:os|as)? (?:dias?|tardes?|noches?)|buenas)(?:\s+(?:hola+|holi|buen(?:os|as)? (?:dias?|tardes?|noches?)|buenas))*(?:\s+senses(?:\s+psicologos)?)?$/;
  if(!onlyGreetings.test(greeting))return null;
  return '👋✨ ¡Bienvenido(a) a Senses Psicólogos! 💙\nGracias por contactarnos 😊\n\nEstamos aquí para brindarte orientación y acompañamiento psicológico en un ambiente de confianza, empatía y profesionalismo 🌿\n\n📩 Déjanos tu nombre y tu consulta, y con gusto te responderemos lo antes posible.';
}
