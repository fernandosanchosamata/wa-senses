export function humanHandoffReply(result:{ticketId?:string;outcomes?:{channel:string;status:string}[]},request='') {
  if(!result.ticketId)return 'Esta solicitud necesita atención del equipo de psicólogos. Puedes solicitar ayuda por los canales de contacto de SENSES.';
  const reprogram=/re\s*program/i.test(request);
  const intro=reprogram?'Claro 😊. Las reprogramaciones las revisa nuestro equipo de psicólogos.':'Gracias por contarnos 💙. Esta solicitud la revisará nuestro equipo de psicólogos.';
  const registered='Ya dejé registrada tu solicitud para que revisen las opciones y puedan contactarte.';
  const emailed=result.outcomes?.some(job=>job.channel==='email'&&job.status==='sent');
  return `${intro} ${registered}${emailed?' También envié el aviso por correo al equipo para que atiendan tu solicitud tan pronto como sea posible.':''}`;
}
