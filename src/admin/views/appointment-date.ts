const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

/** Explicit day/month/year controls do not inherit the browser's US date order. */
export function appointmentDateFields(year=new Date().getFullYear()):string {
  return `<fieldset lang="es-PE" style="border:0;padding:0;margin:10px 0"><legend>Fecha de la cita · día / mes / año</legend><div style="display:grid;grid-template-columns:75px minmax(120px,1fr) 90px;gap:8px">
    <label>Día<select name="date_day" required><option value="">Día</option>${Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('')}</select></label>
    <label>Mes<select name="date_month" required><option value="">Mes</option>${months.map((month,i)=>`<option value="${i+1}">${month}</option>`).join('')}</select></label>
    <label>Año<input name="date_year" type="number" inputmode="numeric" min="2000" max="2100" value="${year}" required></label>
  </div></fieldset>`;
}

export function appointmentDateFrom(form:FormData):string {
  const day=String(form.get('date_day')??''),month=String(form.get('date_month')??''),year=String(form.get('date_year')??'');
  if(day||month||year){
    if(!/^\d{1,2}$/.test(day)||!/^\d{1,2}$/.test(month)||!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>2100)return '';
    return `${year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}`;
  }
  // Previously opened pages send the native date control's ISO value.
  return String(form.get('date')??'');
}
