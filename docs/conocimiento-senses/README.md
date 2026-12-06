# Contenidos y respaldos de SENSES

El respaldo principal se mantiene en [Textos para el panel](./textos-para-panel/LEEME.md). Los conocimientos se conservan únicamente en [archivos TXT](./textos-para-panel/conocimiento/), sin una segunda carpeta de copias Markdown.

- [Contexto esencial](./textos-para-panel/contexto-esencial.txt).
- [Indicaciones del negocio para el asistente](./textos-para-panel/instrucciones-del-agente.txt).
- [Instrucciones oficiales de pago](./textos-para-panel/instrucciones-oficiales-pago.txt).
- [Configuración no secreta](./textos-para-panel/configuracion-asistente.txt).
- [Manifiesto del respaldo](./textos-para-panel/respaldo-manifiesto.json): títulos, identificadores, fechas y huellas de verificación.

El bot utiliza D1 y Vectorize. No lee directamente estos archivos. Editar el panel actualiza el conocimiento publicado, pero no sincroniza los TXT locales; el respaldo se actualiza mediante [el script de exportación](../../scripts/backup-business-content.cjs).

Los PDF son fuentes locales y están excluidos de Git. Los documentos antiguos de esta carpeta, fuera de los respaldos indicados, son referencias históricas y no deben utilizarse para restaurar datos vigentes sin revisarlos.
