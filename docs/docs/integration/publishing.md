---
id: publishing
title: Documentation Publishing
sidebar_label: Publishing
description: How the ZPLC documentation is checked, built and deployed to GitHub Pages, and how to snapshot a release.
tags: [operations, docs, github-pages]
---

# Documentation Publishing

The documentation is built with Docusaurus and deployed to GitHub Pages by GitHub Actions. This page tells you what checks a page change must pass, when it reaches the site, how to snapshot a release and how to put a bad deployment right.

## Check a change before you open the pull request

Run this once from the repository root:

```bash
bun run check:docs
```

It is the whole chain that CI splits over two workflows: the generators in `--check` mode, the claim checks, the page validator, the runnable samples, the configuration fragments, the screenshot manifest, the site build, the search index and the pages of the built site. A defect shows here before it shows in review.

## What CI runs

### Every pull request and push: CI

- **`bun test ./tools/docs`**, in the `typescript` job, holds the tests of the generators and of the checks, among them the configuration fragments, the screenshot manifest and the claims about capabilities (`check_capability_claims.ts`).
- **The `docs-and-truth` job** of `.github/workflows/ci.yml` runs these in order:
  1. `python3 tools/docs/validate_docs_pages.py` refuses a page that ends mid-sentence, a page that the sidebar neither lists nor leads to by links, and an English page whose Spanish twin has a different structure (or the reverse).
  2. The `--check` mode of the generators for the known limits, the function reference, the source references and the language reference: a generated page that differs from what its generator writes fails.
  3. `bun tools/docs/check_doc_claims.ts` checks that the files, commands and options a page names exist.
  4. `bun tools/docs/check-docs-samples.ts` compiles each `runnable` sample and runs the ones that state a result.
  5. `bun run docs:generate`, `bun run docs:validate` and `git diff --exit-code -- docs/docs docs/i18n` regenerate every reference and fail if anything changed.
  6. `bun run docs:build` builds the site. Docusaurus is configured with `onBrokenLinks`, `onBrokenAnchors` and `onBrokenMarkdownLinks` set to `throw`, so a broken internal link, or a link to a heading that no longer exists, fails the build.
  7. `bun tools/docs/check-site-pages.ts` and `bun test ./docs/src` read the built site: what the landing and the download page must say and offer, in every language.

### Changes under `docs/`: Deploy Documentation

`.github/workflows/deploy-docs.yml` runs on a pull request, and on a push to `master`, that touches the documentation or a source its pages are generated from: `docs/`, `tools/docs/`, the application, the compiler, the core and its headers, or `firmware/app/boards/boards.json`. It regenerates and validates the references, builds the site and keeps `docs/build` as an artifact. Neither of the two deploys.

### A published release: deployment {#pushes-to-the-main-branches-deployment}

The site changes with a release and not before. When a person publishes a release, the same workflow builds the site from the tag of that release and a second job deploys it to the `github-pages` environment, at `https://eduardojvieira.github.io/ZPLC/`. A prerelease (`-rc.<n>`) does not deploy, and neither does a release that is not the highest stable version, such as a fix of 2.0 made after 2.1.0.

A person can also start the workflow by hand, for a fix of the pages alone, with the branch, tag or commit to publish. `tools/ci/docs-dispatch-guard.ts` refuses a ref that does not descend from the tag of the latest release, or that changes anything outside `docs/` since that tag.

## Publish new documentation

1. Make your change in a feature branch, in English and Spanish together.
2. Run `bun run check:docs`.
3. Open a pull request, and wait for the `docs-and-truth` job of CI and the build job of Deploy Documentation to pass.
4. Merge it. The page reaches the site with the next release. When it cannot wait, a person makes the same change on a branch that changes nothing outside `docs/` and starts Deploy Documentation by hand with that branch. Start the branch from the last one that was published by hand since the latest release, or from the tag of that release when there is none: a deployment replaces the whole site, so a branch cut from the tag again takes the earlier fixes off it, and nothing warns you.

## Retire or rename a page

A page that has been published keeps its address. When you merge or remove one, add an entry to the `redirects` list of `@docusaurus/plugin-client-redirects` in `docs/docusaurus.config.js`. The plugin runs once per language, so one entry covers both. The list holds the seven pages the 2.0 rewrite merged or retired.

## Snapshot a release

The site publishes a single version, with no version selector, until the first snapshot exists (`docs/versions.json` is empty). No release has one: the pages of an earlier release are read in the repository, at its tag. If the project decides to keep one, these are the steps, for a release such as `2.0.0`:

1. Create a branch for the release.
2. Run `cd docs && bun run docusaurus docs:version 2.0.0`. It writes the English and the Spanish version.
3. Commit what the command wrote: `docs/versions.json`, the `versioned_docs` and `versioned_sidebars` folders of `docs/`, and the `version-2.0.0` folder of `docs/i18n/es/docusaurus-plugin-content-docs/`.
4. Add the version selector (`type: 'docsVersionDropdown'`) to the navbar items of `docs/docusaurus.config.js`, run `bun run check:docs`, and open the pull request.

## Roll back a bad deployment

The site is built from the tag of the latest release, or from the last branch published by hand since then, so a revert on `master` alone does not change it.

1. Create a branch from the last branch published by hand, or from the tag of the latest release when there is none, so that the other fixes stay. Correct the page there, or run `git revert <bad-commit-hash>` when the bad change is a commit of a manual deployment. Change nothing outside `docs/`.
2. Push the branch and start **Deploy Documentation** by hand (**Actions**, **Run workflow**) with that branch as its `ref`.
3. Make the same correction on `master` with a pull request, so that the next release keeps it.
