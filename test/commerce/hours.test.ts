import {describe,it,expect} from 'vitest';
import {emptyHours,hoursReply,intervals,parseHours,resolveHours} from '../../src/commerce/hours';

const context=`La atención se desarrolla principalmente en los siguientes turnos:
de lunes a viernes
Mañana: de 8:00 a. m. a 1:00 p. m.
Tarde: de 2:00 p. m. a 8:00 p. m.`;
const schedule=()=>resolveHours(undefined,context)!;

describe('Horarios de Perú',()=>{
  it('solo reconoce la versión conocida del contexto y prioriza los ajustes',()=>{
    expect(resolveHours(undefined,context.replace('8:00','9:00'))).toBeUndefined();
    expect(resolveHours(JSON.stringify(emptyHours()),context)?.week.general[1]).toBe('?');
    expect(hoursReply(schedule(),'¿Cuál es su horario?')).toContain('lunes a viernes · 08:00 a 13:00 y 14:00 a 20:00');
    expect(hoursReply(schedule(),'¿Atienden los sábados?')).toContain('sábado · por confirmar');
  });
  it.each([['13:00',true],['17:59',true],['18:00',false],['18:59',false],['19:00',true]])('usa límites semiabiertos en Lima, UTC %s',(time,open)=>{
    expect(hoursReply(schedule(),'¿Están abiertos ahora?',new Date('2026-12-14T'+time+':00Z'))).toContain(open?'dentro':'fuera');
  });
  it('aplica mañana, medianoche local y excepción por modalidad',()=>{
    const h=schedule(),now=new Date('2026-12-15T01:00:00Z');
    h.exceptions['2026-12-15']={general:'cerrado',virtual:'17:00-20:00'};
    expect(hoursReply(h,'¿Están abiertos ahora?',now)).toContain('fuera');
    expect(hoursReply(h,'¿Atienden mañana?',now)).toContain('martes 15/12/2026\nPresencial · cerrado\nVirtual · 17:00 a 20:00');
    expect(hoursReply(h,'¿Y los sábados?',now,'Horario general (hora de Perú)')).toContain('sábado · por confirmar');
    expect(hoursReply(h,'¿Y los sábados?',now)).toBeUndefined();
    expect(hoursReply(h,'¿Puedo ir mañana a las 7 pm en modalidad virtual?',now)).toContain('19:00 están dentro');
    expect(hoursReply(h,'¿Atienden el 15/12/2026 a las 20:00 virtual?',now)).toContain('fuera');
  });
  it("consulta excepciones por día próximo y fecha escrita",()=>{
    const h=schedule(),now=new Date("2026-12-21T15:00:00Z");
    h.exceptions["2026-12-25"]={general:"cerrado"};
    for(const text of ["¿Atienden este viernes?", "¿Atienden el 25 de diciembre de 2026?"])
      expect(hoursReply(h,text,now)).toContain("25/12/2026 · cerrado");
    expect(hoursReply(h,"¿Atienden mañana por la mañana?",now)).toContain("22/12/2026");
  });
  it.each(['precio y horario','quiero pagar','primera atención hoy','quiero hablar con el equipo sobre horarios'])('no intercepta %s',text=>{
    expect(hoursReply(schedule(),text)).toBeUndefined();
  });
  it.each(['12:00-11:00','08:00-13:00, 12:30-15:00','25:00-26:00','texto','09:00-09:00'])('rechaza %s',v=>{
    expect(()=>intervals(v)).toThrow();
  });
  it('rechaza fechas inexistentes o duplicadas',()=>{
    const f=new FormData();
    for(const mode of ['general','virtual','presencial'])for(let i=0;i<7;i++)f.set(mode+i,'');
    f.set('date','2026-02-30');f.set('mode','general');f.set('hours','cerrado');
    expect(()=>parseHours(f)).toThrow();
    f.set('date','2026-02-28');
    expect(parseHours(f).exceptions['2026-02-28'].general).toBe('cerrado');
    for(const k of ['date','mode','hours'])f.append(k,f.get(k)!);
    expect(()=>parseHours(f)).toThrow();
  });
});
