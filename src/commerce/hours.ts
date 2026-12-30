export const days = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
export const modes = ['general','presencial','virtual'] as const;
export type Mode = typeof modes[number];
export type Week = Record<Mode,string[]>;
export type Hours = {week:Week; exceptions:Record<string,Partial<Record<Mode,string>>>};
export const zone = 'America/Lima';
export const legacyHours = /La atención se desarrolla principalmente en los siguientes turnos:\s*de lunes a viernes\s*Mañana: de 8:00 a\. m\. a 1:00 p\. m\.\s*Tarde: de 2:00 p\. m\. a 8:00 p\. m\./i;

export function emptyHours():Hours {
  return {week:{general:Array(7).fill('?'),presencial:Array(7).fill(''),virtual:Array(7).fill('')},exceptions:{}};
}

// A blank modality inherits. A question mark means unconfirmed, never closed.
export function intervals(input:string):string {
  const value=input.trim();
  if(['','?','cerrado'].includes(value))return value;
  let last='';
  return value.split(',').map(part=>{
    const pair=part.trim().match(/^((?:[01]\d|2[0-3]):[0-5]\d)\s*-\s*((?:[01]\d|2[0-3]):[0-5]\d)$/);
    if(!pair||pair[1]>=pair[2]||pair[1]<last)throw Error('Usa turnos ordenados sin solapamientos, por ejemplo 08:00-13:00, 14:00-20:00.');
    last=pair[2];
    return pair[1]+'-'+pair[2];
  }).join(', ');
}

function validDate(value:string){
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}

export function parseHours(form:FormData):Hours {
  const hours=emptyHours();
  for(const mode of modes)for(let i=0;i<7;i++){
    const raw=form.get(mode+i);
    if(typeof raw!=='string'||raw.length>160)throw Error('Horario semanal incompleto o demasiado largo.');
    hours.week[mode][i]=intervals(raw)||(mode==='general'?'?':'');
  }
  const dates=form.getAll('date'),values=form.getAll('hours'),scopes=form.getAll('mode');
  if(dates.length>365||dates.length!==values.length||dates.length!==scopes.length)throw Error('Revisa las excepciones.');
  dates.forEach((date,i)=>{
    const value=String(values[i]).trim(), mode=scopes[i] as Mode;
    if(!date&&!value)return;
    if(typeof date!=='string'||!validDate(date)||!modes.includes(mode)||!value||value.length>160)throw Error('Cada excepción necesita fecha, modalidad y horario.');
    const entry=hours.exceptions[date]??={};
    if(entry[mode])throw Error('Hay dos excepciones para la misma fecha y modalidad.');
    entry[mode]=intervals(value);
  });
  return hours;
}

export function resolveHours(raw:string|undefined,context:string):Hours|undefined {
  if(raw){
    try{
      const saved=JSON.parse(raw) as Hours;
      if(!saved.exceptions||!modes.every(m=>Array.isArray(saved.week[m])&&saved.week[m].length===7))throw Error();
      for(const mode of modes)for(const slot of saved.week[mode]){
        if(typeof slot!=='string'||intervals(slot)!==slot||(!slot&&mode==='general'))throw Error();
      }
      for(const [date,entries] of Object.entries(saved.exceptions)){
        if(!validDate(date))throw Error();
        for(const [mode,slot] of Object.entries(entries)){
          if(!modes.includes(mode as Mode)||!slot||intervals(slot)!==slot)throw Error();
        }
      }
      return saved;
    }catch{return emptyHours();}
  }
  if(!legacyHours.test(context))return;
  const hours=emptyHours();
  hours.week.general.fill('08:00-13:00, 14:00-20:00',1,6);
  return hours;
}

function dayValue(h:Hours,mode:Mode,i:number,date?:string){
  const special=date?h.exceptions[date]:undefined;
  return special?.[mode]||special?.general||h.week[mode][i]||h.week.general[i];
}
const label=(value:string)=>value==='?'?'por confirmar':value==='cerrado'?'cerrado':value.replaceAll('-', ' a ').replaceAll(', ',' y ');
function weekly(h:Hours,mode:Mode){
  const groups:string[]=[];
  for(let n=1;n<=7;n++){
    const first=n,value=dayValue(h,mode,n%7);
    while(n<7&&dayValue(h,mode,(n+1)%7)===value)n++;
    const range=days[first%7]+(n>first?' a '+days[n%7]:'');
    groups.push(range+' · '+label(value));
  }
  return groups.join('\n');
}
export function hoursPrompt(h:Hours){
  return '\n<horario_institucional>Hora de Perú. Prevalece sobre textos anteriores. No garantiza cupos. Una excepción por fecha sustituye el horario semanal.\n'+
    modes.filter(m=>m==='general'||h.week[m].some(Boolean)).map(m=>m+'\n'+weekly(h,m)).join('\n')+
    '\nExcepciones por fecha '+JSON.stringify(h.exceptions).replaceAll('?', 'por confirmar')+'</horario_institucional>';
}

const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function hoursReply(h:Hours,text:string,now=new Date(),previous=''){
  // A short follow-up only inherits the subject of an actual hours reply.
  if(previous.includes('(hora de Perú)')&&/^[¿ ]*(?:y )?(?:(?:el|los) )?(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|hoy|manana|ahora|fin de semana)[ ?!.]*$/.test(normalize(text)))text='Horario '+text;
  const s=normalize(text);
  const asks=/\b(?:horarios?|que dias|a que hora|atiende|abierto hoy|atienden|atencion|abren|cierran|abiert[oa]s?|cerrad[oa]s?|puedo ir|puedo asistir|hasta que hora)\b/.test(s);
  if(!asks||/\b(?:precios?|cuesta|pago|pagar|reprogramar|cancelar|llamada|hablar con|costo|direccion|tarifa|paquetes?|telefono|ubicacion|quiero reservar|quiero agendar|ya recibi|primera atencion)\b/.test(s))return;
  const keys=normalize(days.join('|')).split('|');
  const named=keys.flatMap((day,i)=>new RegExp('\\b'+day+'s?\\b').test(s)?[i]:[]);
  const afterWork=/\b(?:trabajo|trabajar|oficina|jornada)\b/.test(s);
  const current=/\b(?:ahora|en este momento)\b/.test(s);
  const tomorrow=/\bmanana\b/.test(s.replace(/\b(?:la|por las) manana\b/g,''));
  const weekend=/fin de semana/.test(s);
  const numeric=s.match(/\b(\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{4})\b/)?.[1];
  const months='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const written=s.match(/\b(\d{1,2}) de ([a-z]+)(?: de(?:l)? (\d{4}))?\b/);
  const month=written?months.indexOf(written[2])+1:0;
  if(!named.length&&!current&&!tomorrow&&!numeric&&!month&&!weekend&&!/\b(?:hoy|horarios?|abren|cierran|que hora|que dias|almuerzo|feriados?|festivos?)\b/.test(s))return;
  const mode:Mode=/\b(?:virtual|online)\b/.test(s)?'virtual':s.includes('presencial')?'presencial':'general';
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const get=(type:string)=>parts.find(p=>p.type===type)!.value;
  const today=get('year')+'-'+get('month')+'-'+get('day');
  let date=numeric?.includes('/')?numeric.split('/').reverse().map(x=>x.padStart(2,'0')).join('-'):numeric;
  if(!date&&written&&month){
    if(!written[3])return '¿Para qué año quieres consultar esa fecha? Puedes escribirla como día/mes/año.';
    date=written[3]+'-'+String(month).padStart(2,'0')+'-'+written[1].padStart(2,'0');
  }
  if(!date&&named.length===1&&/\b(?:este|proximo)\b/.test(s)&&!current){
    const delta=(named[0]-new Date(today).getUTCDay()+7)%7||(/\bproximo\b/.test(s)?7:0);
    date=new Date(Date.parse(today)+delta*86400000).toISOString().slice(0,10);
  }
  if(date&&!validDate(date))return '¿Puedes confirmar la fecha en formato día/mes/año?';
  if(!date&&(current||tomorrow||/\bhoy\b/.test(s)))date=new Date(Date.parse(today)+(tomorrow?(/pasado manana/.test(s)?2:1)*86400000:0)).toISOString().slice(0,10);
  const requested=s.match(/\b(?:a las? |desde las? )?(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?\s*m\b/)??s.match(/\b(\d{1,2}):([0-5]\d)\b/);
  const requestedHour=requested?Number(requested[1]):undefined;
  const clock=requested&&requestedHour!==undefined&&requestedHour<24&&(!requested[3]||requestedHour>=1&&requestedHour<=12)
    ?String(requested[3]?requestedHour%12+(requested[3]==='p'?12:0):requestedHour).padStart(2,'0')+':'+(requested[2]??'00'):undefined;
  const caution='Las citas se coordinan previamente con el equipo según disponibilidad.';
  const closing=afterWork?'¿Desde qué hora podrías asistir al salir del trabajo?':previous.includes('(hora de Perú)')?'':caution;
  let detail='';
  if(mode==='general'&&(date||named.length||weekend)){
    const indices=date?[new Date(date).getUTCDay()]:weekend?[6,0]:named;
    if(indices.some(i=>dayValue(h,'virtual',i,date)!==dayValue(h,'presencial',i,date))){
      const rows=indices.map(i=>days[i]+(date?' '+date.split('-').reverse().join('/'):'')+'\nPresencial · '+label(dayValue(h,'presencial',i,date))+'\nVirtual · '+label(dayValue(h,'virtual',i,date)));
      return 'Horarios por modalidad (hora de Perú)\n'+rows.join('\n')+(closing?'\n\n'+closing:'');
    }
  }
  if(date){
    const day=new Date(date).getUTCDay(),value=dayValue(h,mode,day,date);
    const time=clock??get('hour')+':'+get('minute');
    const open=value.split(', ').some(slot=>slot.slice(0,5)<=time&&time<slot.slice(6));
    if(clock&&value!=='?')detail='Las '+clock+(open?' están dentro':' están fuera')+' del horario de atención. ';
    else if(current&&date===today&&value!=='?')detail=open?'Ahora estamos dentro del horario de atención. ':'Ahora estamos fuera del horario de atención. ';
    detail+=days[day]+' '+date.split('-').reverse().join('/')+' · '+label(value);
  }else if(weekend||named.length){
    detail=(weekend?[6,0]:named).map(i=>days[i]+' · '+label(dayValue(h,mode,i))).join('\n');
  }else if(mode==='general'&&(h.week.virtual.some(Boolean)||h.week.presencial.some(Boolean))){
    detail='Presencial\n'+weekly(h,'presencial')+'\nVirtual\n'+weekly(h,'virtual');
  }else detail=weekly(h,mode);
  if(!date&&/\b(?:feriados?|festivos?)\b/.test(s))return '¿Qué fecha quieres consultar? Indica día/mes/año para revisar el horario especial.';
  const intro=afterWork?'Entiendo que buscas una cita después del trabajo. ':'';
  return intro+'Horario '+mode+' (hora de Perú)\n'+detail+(closing?'\n\n'+closing:'');
}
