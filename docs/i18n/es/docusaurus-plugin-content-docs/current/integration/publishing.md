---
id: publishing
title: Publicación de la documentación
sidebar_label: Publicación
description: Cómo se comprueba, se construye y se publica la documentación de ZPLC en GitHub Pages, y cómo guardar una instantánea de una versión.
tags: [operations, docs, github-pages]
---

# Publicación de la documentación

La documentación se construye con Docusaurus y GitHub Actions la publica en GitHub Pages. Esta página indica qué verificaciones debe pasar el cambio de una página, cuándo llega al sitio, cómo guardar una instantánea de una versión y cómo corregir una publicación defectuosa.

## Verifique un cambio antes de abrir el pull request

Ejecute esto una vez desde la raíz del repositorio:

```bash
bun run check:docs
```

Es la cadena completa que CI reparte en dos flujos de trabajo: los generadores en modo `--check`, las verificaciones de afirmaciones, el validador de páginas, los ejemplos ejecutables, los fragmentos de configuración, el manifiesto de capturas, la compilación del sitio, el índice de búsqueda y las páginas del sitio construido. Un defecto aparece aquí antes de aparecer en la revisión.

## Qué ejecuta CI

### Cada pull request y cada push: CI

- **`bun test ./tools/docs`**, en el trabajo `typescript`, contiene las pruebas de los generadores y de las verificaciones, entre ellas los fragmentos de configuración, el manifiesto de capturas y las afirmaciones sobre capacidades (`check_capability_claims.ts`).
- **El trabajo `docs-and-truth`** de `.github/workflows/ci.yml` ejecuta, en orden:
  1. `python3 tools/docs/validate_docs_pages.py` rechaza una página que termina a mitad de frase, una página que la barra lateral no enumera y a la que tampoco conduce por enlaces, y una página en inglés cuya gemela en español tiene otra estructura (o al revés).
  2. El modo `--check` de los generadores de límites conocidos, referencia de funciones, referencias de código fuente y referencia de lenguajes: una página generada que difiere de lo que escribe su generador falla.
  3. `bun tools/docs/check_doc_claims.ts` verifica que existan los archivos, comandos y opciones que nombra una página.
  4. `bun tools/docs/check-docs-samples.ts` compila cada ejemplo `runnable` y ejecuta los que declaran un resultado.
  5. `bun run docs:generate`, `bun run docs:validate` y `git diff --exit-code -- docs/docs docs/i18n` regeneran cada referencia y fallan si algo cambió.
  6. `bun run docs:build` construye el sitio. Docusaurus tiene `onBrokenLinks`, `onBrokenAnchors` y `onBrokenMarkdownLinks` en `throw`, así que un enlace interno roto, o un enlace a un encabezado que ya no existe, hace fallar la compilación.
  7. `bun tools/docs/check-site-pages.ts` y `bun test ./docs/src` leen el sitio construido: lo que la página de inicio y la de descarga deben decir y ofrecer, en cada idioma.

### Cambios bajo `docs/`: Deploy Documentation

`.github/workflows/deploy-docs.yml` se ejecuta en un pull request, y en un push a `master`, que toque la documentación o una fuente de la que se generan sus páginas: `docs/`, `tools/docs/`, la aplicación, el compilador, el núcleo y sus encabezados, o `firmware/app/boards/boards.json`. Regenera y valida las referencias, construye el sitio y conserva `docs/build` como artefacto. Ninguno de los dos publica.

### Una versión publicada: publicación del sitio {#pushes-a-las-ramas-principales-publicación}

El sitio cambia con una versión y no antes. Cuando una persona publica una versión, el mismo flujo de trabajo construye el sitio desde la etiqueta de esa versión y un segundo trabajo lo publica en el entorno `github-pages`, en `https://eduardojvieira.github.io/ZPLC/`. Una versión preliminar (`-rc.<n>`) no publica el sitio, y tampoco lo hace una versión que no sea la estable más alta, como una corrección de 2.0 hecha después de 2.1.0.

Una persona también puede iniciar el flujo de trabajo a mano, para corregir solo las páginas, con la rama, la etiqueta o el commit que se debe publicar. `tools/ci/docs-dispatch-guard.ts` rechaza una referencia que no desciende de la etiqueta de la última versión, o que cambia algo fuera de `docs/` desde esa etiqueta.

## Publicar documentación nueva

1. Haga su cambio en una rama de funcionalidad, en inglés y en español a la vez.
2. Ejecute `bun run check:docs`.
3. Abra un pull request y espere a que pasen el trabajo `docs-and-truth` de CI y el trabajo de compilación de Deploy Documentation.
4. Fusiónelo. La página llega al sitio con la próxima versión. Cuando no puede esperar, una persona hace el mismo cambio en una rama que no cambia nada fuera de `docs/` e inicia Deploy Documentation a mano con esa rama. Cree la rama desde la última que se publicó a mano después de la última versión, o desde la etiqueta de esa versión cuando no hay ninguna: una publicación reemplaza el sitio entero, así que una rama creada otra vez desde la etiqueta quita del sitio las correcciones anteriores, y nada lo advierte.

## Retirar o renombrar una página

Una página ya publicada conserva su dirección. Cuando fusione o elimine una, agregue una entrada a la lista `redirects` de `@docusaurus/plugin-client-redirects` en `docs/docusaurus.config.js`. El complemento se ejecuta una vez por idioma, así que una entrada cubre ambos. La lista contiene las siete páginas que la reescritura de 2.0 fusionó o retiró.

## Guardar una instantánea de una versión

El sitio publica una sola versión, sin selector de versión, hasta que exista la primera instantánea (`docs/versions.json` está vacío). Ninguna versión tiene una: las páginas de una versión anterior se leen en el repositorio, en su etiqueta. Si el proyecto decide guardar una, estos son los pasos, para una versión como `2.0.0`:

1. Cree una rama para la versión.
2. Ejecute `cd docs && bun run docusaurus docs:version 2.0.0`. Escribe la versión en inglés y en español.
3. Confirme lo que escribió el comando: `docs/versions.json`, las carpetas `versioned_docs` y `versioned_sidebars` de `docs/`, y la carpeta `version-2.0.0` de `docs/i18n/es/docusaurus-plugin-content-docs/`.
4. Agregue el selector de versión (`type: 'docsVersionDropdown'`) a los elementos de la barra de navegación de `docs/docusaurus.config.js`, ejecute `bun run check:docs` y abra el pull request.

## Deshacer una publicación defectuosa

El sitio se construye desde la etiqueta de la última versión, o desde la última rama publicada a mano después de ella, así que una reversión solo en `master` no lo cambia.

1. Cree una rama desde la última rama publicada a mano, o desde la etiqueta de la última versión cuando no hay ninguna, para que las demás correcciones se conserven. Corrija ahí la página, o ejecute `git revert <hash-del-commit-defectuoso>` cuando el cambio defectuoso es un commit de una publicación manual. No cambie nada fuera de `docs/`.
2. Suba la rama e inicie **Deploy Documentation** a mano (**Actions**, **Run workflow**) con esa rama como su `ref`.
3. Haga la misma corrección en `master` con un pull request, para que la próxima versión la conserve.
