UPDATE commercial_offers
SET description='Servicio de atención psicológica familiar y de pareja. El profesional y el horario de la cita se coordinan con el equipo de SENSES.',
 updated_at=MAX(updated_at+1,CAST(strftime('%s','now') AS INTEGER)*1000)
WHERE id='senses:da0eddd43b33ec2133dbd13c'
 AND description='Modalidad, adelanto y condiciones pendientes de completar.';
