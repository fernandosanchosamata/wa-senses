import { days, emptyHours, modes, resolveHours } from '../../commerce/hours';

export function hoursEditor(raw:string|undefined,context:string,esc:(s:string)=>string,saved=false){
  const resolved=resolveHours(raw,context);
  const hours=resolved??emptyHours();
  const field=(name:string,value:string,title:string)=>`<input aria-label="${title}" name="${name}" maxlength="160" value="${esc(value)}" placeholder="${name.startsWith('general')?'Por confirmar':'Hereda general'}">`;
  const exception=(date='',mode='general',value='')=>`<div class="exception">
    <input type="date" aria-label="Fecha" name="date" value="${esc(date)}">
    <select aria-label="Modalidad" name="mode">${modes.map(m=>`<option${m===mode?' selected':''}>${m}</option>`).join('')}</select>
    ${field('hours',value,'Turnos excepcionales')}
    <button type="button" onclick="this.parentElement.remove()">Quitar</button></div>`;
  return `<details id="hours" class="bg-panel border border-line" style="padding:20px;border-radius:14px;margin-bottom:16px" ${saved?'open':''}>
    <summary style="cursor:pointer;font-weight:600">Horarios de atención · Perú</summary>
    <style>#hours input,#hours select{width:100%;padding:9px;border:1px solid #8893a855;border-radius:7px;color:inherit;background:var(--panel);font-size:13px}#hours td,#hours th{padding:5px;text-align:left}#hours p{font-size:13px;margin:12px 0}#hours button{cursor:pointer;padding:8px 12px;border-radius:8px;border:1px solid #8893a855}#hours .exception{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin:8px 0}</style>
    ${saved?'<p role="status">✓ Horarios guardados.</p>':''}
    ${!raw&&resolved?'<p>Turnos leídos del perfil del negocio. Al guardar, este panel será la fuente de horarios.</p>':''}
    <form method="post" action="/admin/kb/hours" hx-boost="false">
    <p>Escribe los turnos en formato de 24 horas, por ejemplo <b>08:00-13:00, 14:00-20:00</b>. Usa <b>cerrado</b> para indicar cierre y <b>?</b> para un horario sin confirmar. Una modalidad en blanco utiliza el horario general.</p>
    <div style="overflow:auto"><table style="width:100%;min-width:730px"><thead><tr><th>Día</th><th>General</th><th>Presencial</th><th>Virtual</th></tr></thead><tbody>
    ${[1,2,3,4,5,6,0].map(i=>`<tr><th scope="row">${days[i]}</th>${modes.map(m=>`<td>${field(m+i,hours.week[m][i],days[i]+' '+m)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <h3 style="margin-top:18px">Feriados y fechas especiales</h3>
    <p>Las excepciones reemplazan el día completo. Si configuras dos excepciones en la misma fecha, la modalidad específica tiene prioridad sobre la general.</p>
    <div id="special-days">${Object.entries(hours.exceptions).sort().flatMap(([d,entries])=>Object.entries(entries).map(([m,v])=>exception(d,m,v))).join('')}</div>
    <template id="new-day">${exception()}</template>
    <button type="button" onclick="document.getElementById('special-days').append(document.getElementById('new-day').content.cloneNode(true))">+ Añadir fecha</button>
    <button type="submit" style="background:var(--accent);color:white">Guardar horarios</button>
    <p>Zona America/Lima. Los turnos no garantizan citas. Retira los horarios anteriores del perfil del negocio después de guardar.</p>
    </form></details>`;
}
