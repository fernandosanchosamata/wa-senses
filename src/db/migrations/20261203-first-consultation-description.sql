-- Approved commercial definition; does not change the price or audience restrictions.
UPDATE commercial_offers
SET description='Consulta o sesión regular con un profesional Senior de especialización intermedia. La categoría se refiere al profesional que brinda la atención, no a la edad del paciente.',
    updated_at=MAX(updated_at+1,CAST(strftime('%s','now') AS INTEGER)*1000)
WHERE name='Consulta o sesión regular' AND category='Senior';
