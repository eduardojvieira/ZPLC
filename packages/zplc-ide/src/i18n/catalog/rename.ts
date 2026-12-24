/** Why a name of the Structured Text editor is not renamed, in English and in Spanish (SU-18, LNG-016). Keys `rename.*`. */
export const renameEn = {
  'rename.noName': 'There is no name at this position.',
  'rename.builtin': '{name} is part of the standard library and cannot be renamed.',
  'rename.notDeclared': 'This name is not declared in the project, so there is nothing to rename.',
  'rename.program': '{name} is a program: the tasks of zplc.json run it by name, so rename it there and in its file together.',
  'rename.invalid': "'{name}' is not a valid name: use letters, digits and underscores, not starting with a digit, and not a keyword.",
  'rename.same': 'The new name is the same as the old one.',
  'rename.broken': 'Rename needs every file of the project to be read, and these have a syntax error: {files}. Fix them first.',
  'rename.taken': "'{newName}' is already declared where {name} is used; renaming would make one of them mean the other.",
  'rename.member': "'{newName}' is already a member of {owner}.",
  'rename.outside': '{name} is also used in a diagram or an instruction list: {files}. Rename it there first, then here.',
  'rename.unread': '{file} could not be read, so nothing was renamed.',
  'rename.incomplete': '{file} could not be changed, so the rename is incomplete: undo it in the files that changed.',
} as const;

export const renameEs: Record<keyof typeof renameEn, string> = {
  'rename.noName': 'No hay ningún nombre en esta posición.',
  'rename.builtin': '{name} es parte de la biblioteca estándar y no se puede renombrar.',
  'rename.notDeclared': 'Este nombre no está declarado en el proyecto, así que no hay nada que renombrar.',
  'rename.program':
    '{name} es un programa: las tareas de zplc.json lo ejecutan por su nombre, así que cámbielo allí y en su archivo a la vez.',
  'rename.invalid':
    "'{name}' no es un nombre válido: use letras, dígitos y guiones bajos, sin empezar por un dígito, y no una palabra reservada.",
  'rename.same': 'El nombre nuevo es igual al anterior.',
  'rename.broken':
    'Para renombrar hay que leer todos los archivos del proyecto, y estos tienen un error de sintaxis: {files}. Corríjalos antes.',
  'rename.taken': "'{newName}' ya está declarado donde se usa {name}; al renombrar, uno de los dos pasaría a significar el otro.",
  'rename.member': "'{newName}' ya es un miembro de {owner}.",
  'rename.outside': '{name} también se usa en un diagrama o en una lista de instrucciones: {files}. Cámbielo antes allí y después aquí.',
  'rename.unread': 'No se pudo leer {file}, así que no se renombró nada.',
  'rename.incomplete': 'No se pudo cambiar {file}, así que el cambio de nombre quedó incompleto: deshágalo en los archivos que cambiaron.',
};
