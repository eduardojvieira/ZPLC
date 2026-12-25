/** Why a rename (F2 in Structured Text) was not made, and what the person can do: one sentence or two for each cause (LNG-016). */
export const renameEn = {
  'rename.refused': '{name} was not renamed',
  'rename.noName': 'There is no name here to rename.',
  'rename.builtin': '{name} is part of the standard library and cannot be renamed.',
  'rename.notDeclared': 'This name is not declared in the project, so there is nothing to rename.',
  'rename.program': '{name} is a program: the tasks in zplc.json run it by name, so it cannot be renamed here.',
  'rename.badName':
    "'{to}' is not a valid name: use letters, digits and underscores, do not start with a digit, and do not use a word of the language.",
  'rename.same': 'The new name is the same as the old one.',
  'rename.broken': 'A rename reads every file of the project. Correct the syntax errors first in: {files}.',
  'rename.taken': "'{to}' is already declared where {name} is used. Choose another name.",
  'rename.member': "'{to}' is already a member of {owner}. Choose another name.",
  'rename.tag':
    '{file} has a communication tag for {name}. In the communication settings, change the symbol of that tag to {to}, then rename {name} again.',
  'rename.interlock':
    '{file} declares an interlock with {name}. In the project folder, change {name} to {to} in {file} with a text editor, then rename it here ' +
    'again.',
  'rename.fixedPlant':
    'The test {file} runs on the plant {plant}, which looks for {name} by that name. {name} cannot be renamed while the project has that test.',
  'rename.sceneEdit':
    'The scene that uses {file} is being edited or has changes that are not saved. In the plant, choose “Done editing” and save the project, ' +
    'then rename {name} again.',
  'rename.takenIn': '{file} already has something named {to}. Choose another name.',
  'rename.unread': '{file} mentions {name} and has an error that does not let ZPLC read it. Correct the error, then rename {name} again.',
  'rename.mention':
    '{file} mentions {name}, and ZPLC cannot tell if it is this one. If it is, change it to {to} in that file first. If not, choose another ' +
    'name there. Then rename {name} again.',
  'rename.more': 'Other files also prevent it: {files}.',
  'rename.unreadable': '{file} could not be read. No file was changed.',
  'rename.notFollowed': '{name} is still in other files',
  'rename.changedSince':
    'These files changed after the rename, so they were left as they are: {files}. Change {from} to {to} in them by hand.',
  'rename.incomplete': '{file} could not be changed. Undo the change in the files that are marked as modified.',
} as const;
export const renameEs: Record<keyof typeof renameEn, string> = {
  'rename.refused': 'No se cambió el nombre de {name}',
  'rename.noName': 'Aquí no hay ningún nombre que cambiar.',
  'rename.builtin': '{name} es parte de la biblioteca estándar y no se le puede cambiar el nombre.',
  'rename.notDeclared': 'Este nombre no está declarado en el proyecto, así que no hay nada que cambiar.',
  'rename.program': '{name} es un programa: las tareas de zplc.json lo ejecutan por su nombre, así que no se puede cambiar aquí.',
  'rename.badName':
    "'{to}' no es un nombre válido: use letras, dígitos y guiones bajos, no empiece con un dígito y no use una palabra del lenguaje.",
  'rename.same': 'El nombre nuevo es igual al anterior.',
  'rename.broken': 'Un cambio de nombre lee todos los archivos del proyecto. Corrija primero los errores de sintaxis en: {files}.',
  'rename.taken': "'{to}' ya está declarado donde se usa {name}. Elija otro nombre.",
  'rename.member': "'{to}' ya es un miembro de {owner}. Elija otro nombre.",
  'rename.tag':
    '{file} tiene una etiqueta de comunicación para {name}. En la configuración de comunicación, cambie el símbolo de esa etiqueta a {to} y vuelva a cambiar el ' +
    'nombre de {name}.',
  'rename.interlock':
    '{file} declara un enclavamiento con {name}. En la carpeta del proyecto, cambie {name} por {to} en {file} con un editor de texto y vuelva a ' +
    'cambiar el nombre aquí.',
  'rename.fixedPlant':
    'La prueba {file} se ejecuta sobre la planta {plant}, que busca {name} por ese nombre. No se puede cambiar el nombre de {name} mientras el ' +
    'proyecto tenga esa prueba.',
  'rename.sceneEdit':
    'La escena que usa {file} se está editando o tiene cambios sin guardar. En la planta, elija “Terminar de editar”, guarde el proyecto y ' +
    'vuelva a cambiar el nombre de {name}.',
  'rename.takenIn': '{file} ya tiene algo con el nombre {to}. Elija otro nombre.',
  'rename.unread': '{file} menciona {name} y tiene un error que no deja leerlo. Corrija el error y vuelva a cambiar el nombre de {name}.',
  'rename.mention':
    '{file} menciona {name}, y ZPLC no puede saber si es este. Si lo es, cámbielo primero por {to} en ese archivo. Si no lo es, elija allí otro ' +
    'nombre. Después vuelva a cambiar el nombre de {name}.',
  'rename.more': 'Otros archivos también lo impiden: {files}.',
  'rename.unreadable': 'No se pudo leer {file}. No se cambió ningún archivo.',
  'rename.notFollowed': '{name} sigue en otros archivos',
  'rename.changedSince':
    'Estos archivos cambiaron después del cambio de nombre y quedaron como están: {files}. Cambie en ellos {from} por {to} a mano.',
  'rename.incomplete': 'No se pudo cambiar {file}. Deshaga el cambio en los archivos marcados como modificados.',
};
