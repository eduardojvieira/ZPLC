/** Text of the Assistant polish (AIX-003, AIX-004, AIX-006, AI-18, AI-20): one name, the modes, the entry points, the connection test. */
export const assistantPolishEn = {
  'assistant.heading': 'Assistant',
  'assistant.mode.ask': 'Ask',
  'assistant.mode.plan': 'Plan',
  'assistant.mode.edit': 'Edit',
  'assistant.mode.debug': 'Debug',
  'assistant.mode.ask.tip': 'Ask: the Assistant explains the project and answers questions. It changes nothing.',
  'assistant.mode.plan.tip': 'Plan: the Assistant lists the steps of a change, without writing it.',
  'assistant.mode.edit.tip': 'Edit: the Assistant proposes a change to the open file, and you review it before it is saved.',
  'assistant.mode.debug.tip': 'Debug: the Assistant looks at the problems and the last run to find what is wrong.',
  'assistant.askHint': 'Ask the Assistant for a hint',
  'assistant.explainProblem': 'Explain with Assistant',
  'assistant.explainFailure': 'Explain this failure',
  'assistant.prompt.explainProblem': 'Explain this problem and how to fix it.',
  'assistant.prompt.explainFailure': 'Explain why this test failed and what to look at.',
  'assistant.prompt.hint': 'Give me a hint for this lesson. Do not give the solution.',
  'assistant.prompt.aboutSelection': 'Explain this selection.',
  'assistant.chip.region': 'Attached context',
  'assistant.chip.remove': 'Remove the attached context',
  'assistant.chip.diagnostic': 'Problem {code} at {place}',
  'assistant.chip.failure': 'Failed test {id}',
  'assistant.chip.lesson': 'Lesson: {title}',
  'assistant.chip.selection': 'Selection: {place}',
  'assistant.lessonStance': 'In a lesson the Assistant gives hints. Only Check says whether the lesson is done.',
  'assistant.withheld.solutionsHidden':
    'The answer came with a change to your files. It is not offered: the classroom setting hides the solutions of this lesson.',
  'assistant.withheld.editMode':
    'The answer came with a change to your files. To review it before you save, choose {mode} and send the request again.',
  'assistant.error.unconfigured': 'The Assistant is off or has no provider. Set it up in "Preferences" → "Assistant".',
  'assistant.error.timeout': 'The provider did not answer in 30 seconds. Try again, or ask for less.',
  'assistant.error.cancelled': 'You cancelled the request.',
  'assistant.error.refused': 'The provider refused the request. Check the address and the model in "Preferences" → "Assistant".',
  'assistant.error.format': 'The answer is not in a form ZPLC can read. Try again, or choose another model.',
  'assistant.error.tooLong': 'The answer is too long to show. Ask for less at a time.',
  'assistant.error.notSent': 'ZPLC did not send the request. Change it and send it again.',
  'assistant.error.secretText':
    'Nothing was sent: your request has a word that announces a key or a password. Say it another way, such as "operator code".',
  'assistant.error.secretContext':
    'Nothing was sent: the attached context has something that looks like a key or a password. Remove it and send the request again.',
  'assistant.error.providerChanged':
    'Nothing was sent: the provider changed while the request was waiting. Send it again if it is for the new one.',
  'assistant.error.noProgram': 'Nothing was sent: to edit, open the program first and make it the active document.',
  'assistant.error.program':
    'Nothing was sent: the open program is too large, cannot be read, or has something that looks like a key or a password.',
  'assistant.error.tooLarge': 'Nothing was sent: the request is too large. Open a smaller program or start a new conversation.',
  'assistant.error.tool': 'The answer asked to run a tool, and the Assistant runs none. Ask for an explanation or a change instead.',
  'assistant.error.empty': 'The model sent no answer. Try again, or say it another way.',
  'assistant.error.cut': 'The answer was cut before its end, so its change cannot be used. Ask for a smaller change.',
  'assistant.error.several': 'The answer has more than one set of changes, and ZPLC cannot tell which one to use. Ask for a single one.',
  'assistant.error.path':
    'The answer changes a file that ZPLC does not let the Assistant write. Ask for a change of a program of src or of zplc.json.',
  'assistant.error.change':
    'The change in the answer is not complete or has more than ZPLC accepts. Ask for the whole text of up to 4 files.',
  'assistant.error.credential': 'The change to zplc.json is not a valid project, or it sets a password or a key. Set those yourself.',
  'assistant.error.action': 'The answer proposes an action the Assistant may not offer, so none of it is used. Ask again without it.',
  'assistant.newConversation': 'New conversation',
  'assistant.followUp': 'The Assistant remembers the last {count} exchanges of this conversation.',
  'assistant.providerChanged': 'The provider changed. What was said and attached before the change is not sent to the new one.',
  'assistant.places': 'Places named in the answer',
  'assistant.test': 'Test connection',
  'assistant.test.running': 'Testing the connection...',
  'assistant.test.ok': 'The connection works ({ms} ms).',
  'assistant.test.endpointNotAllowed':
    'This address is not allowed. Use https, or http only to localhost, 127.0.0.1 or [::1] (a model running on this computer).',
  'assistant.test.unconfigured': 'Save the address and the model first, and store a key unless the address is on this computer.',
  'assistant.test.vault':
    'This computer cannot store the key safely, so the connection cannot use one. Use a local address, or enable the system key store.',
  'assistant.test.timeout': 'The provider did not answer in 10 seconds. Check that it is running and that the address is right.',
  'assistant.test.unavailable': 'The connection test could not run.',
  'assistant.endpoint.placeholder': 'https://api.openai.com',
  'assistant.endpoint.examples':
    'Examples: https://api.openai.com for a hosted provider; http://localhost:11434 (Ollama) or http://localhost:1234 (another local server) for a model on this computer, which needs no key.',
  'command.ai.askAboutSelection': 'Ask the Assistant about the selection',
  'command.ai.connectMcp': 'Connect an AI agent (MCP)',
} as const;
export const assistantPolishEs: Record<keyof typeof assistantPolishEn, string> = {
  'assistant.heading': 'Asistente',
  'assistant.mode.ask': 'Preguntar',
  'assistant.mode.plan': 'Planificar',
  'assistant.mode.edit': 'Editar',
  'assistant.mode.debug': 'Depurar',
  'assistant.mode.ask.tip': 'Preguntar: el Asistente explica el proyecto y responde preguntas. No cambia nada.',
  'assistant.mode.plan.tip': 'Planificar: el Asistente enumera los pasos de un cambio, sin escribirlo.',
  'assistant.mode.edit.tip': 'Editar: el Asistente propone un cambio al archivo abierto, y usted lo revisa antes de guardarlo.',
  'assistant.mode.debug.tip': 'Depurar: el Asistente examina los problemas y la última ejecución para encontrar qué falla.',
  'assistant.askHint': 'Pedir una pista al Asistente',
  'assistant.explainProblem': 'Explicar con el Asistente',
  'assistant.explainFailure': 'Explicar esta falla',
  'assistant.prompt.explainProblem': 'Explique este problema y cómo corregirlo.',
  'assistant.prompt.explainFailure': 'Explique por qué falló esta prueba y qué debo revisar.',
  'assistant.prompt.hint': 'Deme una pista para esta lección. No me dé la solución.',
  'assistant.prompt.aboutSelection': 'Explique esta selección.',
  'assistant.chip.region': 'Contexto adjunto',
  'assistant.chip.remove': 'Quitar el contexto adjunto',
  'assistant.chip.diagnostic': 'Problema {code} en {place}',
  'assistant.chip.failure': 'Prueba fallida {id}',
  'assistant.chip.lesson': 'Lección: {title}',
  'assistant.chip.selection': 'Selección: {place}',
  'assistant.lessonStance': 'En una lección el Asistente da pistas. Solo Comprobar indica si la lección está completa.',
  'assistant.withheld.solutionsHidden':
    'La respuesta trajo un cambio para sus archivos. No se ofrece: el ajuste de aula oculta las soluciones de esta lección.',
  'assistant.withheld.editMode':
    'La respuesta trajo un cambio para sus archivos. Para revisarlo antes de guardarlo, elija {mode} y envíe la solicitud de nuevo.',
  'assistant.error.unconfigured': 'El Asistente está apagado o no tiene un proveedor. Configúrelo en "Preferencias" → "Asistente".',
  'assistant.error.timeout': 'El proveedor no respondió en 30 segundos. Intente de nuevo o pida menos.',
  'assistant.error.cancelled': 'Usted canceló la solicitud.',
  'assistant.error.refused': 'El proveedor rechazó la solicitud. Revise la dirección y el modelo en "Preferencias" → "Asistente".',
  'assistant.error.format': 'La respuesta no tiene una forma que ZPLC pueda leer. Intente de nuevo o elija otro modelo.',
  'assistant.error.tooLong': 'La respuesta es demasiado larga para mostrarla. Pida menos por vez.',
  'assistant.error.notSent': 'ZPLC no envió la solicitud. Cámbiela y envíela de nuevo.',
  'assistant.error.secretText':
    'No se envió nada: su solicitud tiene una palabra que anuncia una clave o una contraseña. Dígalo de otra forma, como "código de operador".',
  'assistant.error.secretContext':
    'No se envió nada: el contexto adjunto tiene algo que parece una clave o una contraseña. Quítelo y envíe la solicitud de nuevo.',
  'assistant.error.providerChanged':
    'No se envió nada: el proveedor cambió mientras la solicitud esperaba. Envíela de nuevo si es para el nuevo.',
  'assistant.error.noProgram': 'No se envió nada: para editar, abra primero el programa y déjelo como documento activo.',
  'assistant.error.program':
    'No se envió nada: el programa abierto es demasiado grande, no se puede leer o tiene algo que parece una clave o una contraseña.',
  'assistant.error.tooLarge':
    'No se envió nada: la solicitud es demasiado grande. Abra un programa menor o empiece una conversación nueva.',
  'assistant.error.tool':
    'La respuesta pidió ejecutar una herramienta, y el Asistente no ejecuta ninguna. Pida una explicación o un cambio.',
  'assistant.error.empty': 'El modelo no envió una respuesta. Intente de nuevo o dígalo de otra forma.',
  'assistant.error.cut': 'La respuesta se cortó antes del final, así que su cambio no se puede usar. Pida un cambio menor.',
  'assistant.error.several': 'La respuesta trae más de un conjunto de cambios, y ZPLC no puede saber cuál usar. Pida uno solo.',
  'assistant.error.path':
    'La respuesta cambia un archivo que ZPLC no deja escribir al Asistente. Pida un cambio de un programa de src o de zplc.json.',
  'assistant.error.change':
    'El cambio de la respuesta está incompleto o tiene más de lo que ZPLC acepta. Pida el texto completo de hasta 4 archivos.',
  'assistant.error.credential': 'El cambio de zplc.json no es un proyecto válido, o fija una contraseña o una clave. Eso lo fija usted.',
  'assistant.error.action':
    'La respuesta propone una acción que el Asistente no puede ofrecer, así que no se usa nada de ella. Pida de nuevo sin eso.',
  'assistant.newConversation': 'Nueva conversación',
  'assistant.followUp': 'El Asistente recuerda los últimos {count} intercambios de esta conversación.',
  'assistant.providerChanged': 'El proveedor cambió. Lo que se dijo y se adjuntó antes del cambio no se envía al nuevo.',
  'assistant.places': 'Lugares mencionados en la respuesta',
  'assistant.test': 'Probar la conexión',
  'assistant.test.running': 'Probando la conexión...',
  'assistant.test.ok': 'La conexión funciona ({ms} ms).',
  'assistant.test.endpointNotAllowed':
    'Esta dirección no está permitida. Use https, o http solo hacia localhost, 127.0.0.1 o [::1] (un modelo que se ejecuta en este equipo).',
  'assistant.test.unconfigured':
    'Guarde primero la dirección y el modelo, y almacene una clave, salvo que la dirección sea de este equipo.',
  'assistant.test.vault':
    'Este equipo no puede guardar la clave de forma segura, por lo que la conexión no puede usar una. Use una dirección local o active el almacén de claves del sistema.',
  'assistant.test.timeout': 'El proveedor no respondió en 10 segundos. Compruebe que está en marcha y que la dirección es correcta.',
  'assistant.test.unavailable': 'No se pudo ejecutar la prueba de conexión.',
  'assistant.endpoint.placeholder': 'https://api.openai.com',
  'assistant.endpoint.examples':
    'Ejemplos: https://api.openai.com para un proveedor alojado; http://localhost:11434 (Ollama) o http://localhost:1234 (otro servidor local) para un modelo en este equipo, que no necesita clave.',
  'command.ai.askAboutSelection': 'Preguntar al Asistente sobre la selección',
  'command.ai.connectMcp': 'Conectar un agente de IA (MCP)',
};
