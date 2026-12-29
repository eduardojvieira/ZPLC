/**
 * ZPLC Project Loader
 *
 * Handles loading project files from the projects/ directory.
 * Uses Vite's import.meta.glob for build-time file discovery.
 *
 * Project structure:
 *   projects/
 *     <project-id>/
 *       zplc.json        <- Project configuration
 *       src/             <- Source files
 *         main.st
 *         *.fbd.json
 *         *.ld.json
 *         *.sfc.json
 */

import type { ProjectFile, ProjectConfig, LoadedProject, PLCLanguage, ZPLCConfig } from '../types';
import { getLanguageFromFilename } from '../types';
import { fileTreeFileId, type ProjectCopyFile } from './fileSystem';
import { parseAndMigrateProject } from '../project/projectModel';
import type { ProjectMigrationChange } from '../project/projectModel';

type LoadedProjectWithMigration = LoadedProject & {
  migrationPreview: {
    sourceSchemaVersion: 1 | 2;
    targetSchemaVersion: 2;
    changes: ProjectMigrationChange[];
  } | null;
};

// =============================================================================
// Vite Glob Imports - Build-time file discovery
// =============================================================================

// The small manifests stay in the start chunk so the Welcome screen lists every example at once (IDE-015). The files of the
// projects are in one chunk of their own that loads the first time one is opened.
const projectConfigModules = import.meta.glob<string>('/projects/*/zplc.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const SOURCE_FILE = /^\/projects\/[^/]+\/src\/[^/]+\.(st|il|ld\.json|fbd\.json|sfc\.json)$/;
const sourceModulesOf = (modules: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(modules).filter(([name]) => SOURCE_FILE.test(name)));

let projectAssets: Promise<Record<string, string>> | null = null;
function loadProjectFilesOnce(): Promise<Record<string, string>> {
  projectAssets ??= import('./projectAssets').then(
    (module) => module.projectAssetModules,
    (error: unknown) => {
      projectAssets = null;
      throw error;
    },
  );
  return projectAssets;
}

// =============================================================================
// Project Discovery
// =============================================================================

export interface ProjectInfo {
  id: string; // Folder name (e.g., "blinky")
  name: string; // Display name from zplc.json
  description?: string;
  version: string;
  path: string; // Full path to project folder
}

/**
 * Get list of all available projects
 */
export function getAvailableProjects(): ProjectInfo[] {
  const projects: ProjectInfo[] = [];

  for (const [path, content] of Object.entries(projectConfigModules)) {
    try {
      const parsed = parseAndMigrateProject(JSON.parse(content) as unknown);
      if (!parsed.ok) {
        console.error('Invalid project configuration', { path, diagnostics: parsed.diagnostics });
        continue;
      }
      const config = parsed.project;

      // Extract project folder name from path: /projects/blinky/zplc.json -> blinky
      const match = path.match(/\/projects\/([^/]+)\/zplc\.json$/);
      if (!match) continue;

      const folderId = match[1];
      if (folderId.endsWith('_starter')) continue;

      projects.push({
        id: folderId,
        name: config.name || folderId,
        description: config.description,
        version: config.version || '1.0.0',
        path: `/projects/${folderId}`,
      });
    } catch {
      console.error('Failed to parse project configuration', { path });
    }
  }

  return projects;
}

// =============================================================================
// Project Loading
// =============================================================================

/**
 * Load a project by its folder ID
 */
export async function loadProject(projectId: string): Promise<LoadedProjectWithMigration | null> {
  const configPath = `/projects/${projectId}/zplc.json`;
  const configContent = projectConfigModules[configPath];

  if (!configContent) {
    console.error(`Project not found: ${projectId}`);
    return null;
  }

  try {
    const parsed = parseAndMigrateProject(JSON.parse(configContent) as unknown);
    if (!parsed.ok) {
      console.error('Invalid project configuration', { projectId, diagnostics: parsed.diagnostics });
      return null;
    }
    const zplcConfig = parsed.project;
    const files = loadProjectFiles(projectId, await loadProjectFilesOnce());
    const config = zplcConfigToProjectConfig(zplcConfig);

    return {
      path: `/projects/${projectId}`,
      zplcConfig,
      files,
      config,
      migrationPreview:
        parsed.changes.length > 0
          ? {
              sourceSchemaVersion: parsed.sourceSchemaVersion,
              targetSchemaVersion: 2,
              changes: parsed.changes,
            }
          : null,
    };
  } catch {
    console.error('Failed to load project configuration', { projectId });
    return null;
  }
}

/** Return every bundled file except the manifest, preserving its project-relative path. */
export async function loadProjectAssets(projectId: string): Promise<ProjectCopyFile[] | null> {
  const prefix = `/projects/${projectId}/`;
  if (!(`${prefix}zplc.json` in projectConfigModules)) return null;
  try {
    const modules = await loadProjectFilesOnce();
    const files = Object.entries(modules)
      .filter(([path]) => path.startsWith(prefix) && path !== `${prefix}zplc.json`)
      .map(([path, content]) => ({ path: path.substring(prefix.length), content }));
    files.sort((a, b) => a.path.localeCompare(b.path));
    return files;
  } catch {
    return null;
  }
}

/**
 * Load all source files for a project from the src/ directory
 */
function loadProjectFiles(projectId: string, projectAssetModules: Record<string, string>): ProjectFile[] {
  const files: ProjectFile[] = [];
  const srcPrefix = `/projects/${projectId}/src/`;
  const projectSourceModules = sourceModulesOf(projectAssetModules);

  for (const [path, content] of Object.entries(projectSourceModules)) {
    if (!path.startsWith(srcPrefix)) continue;

    // Get just the filename without the src/ prefix
    const filename = path.substring(srcPrefix.length);
    const language = getLanguageFromFilename(filename);
    const fileId = fileTreeFileId(`src/${filename}`);

    files.push({
      id: fileId,
      name: filename,
      language,
      content,
      isModified: false,
      path: `src/${filename}`, // Store relative path from project root
    });
  }

  // Sort files: main first, then alphabetically
  files.sort((a, b) => {
    const aIsMain = a.name.toLowerCase().startsWith('main');
    const bIsMain = b.name.toLowerCase().startsWith('main');
    if (aIsMain && !bIsMain) return -1;
    if (!aIsMain && bIsMain) return 1;
    return a.name.localeCompare(b.name);
  });

  return files;
}

/**
 * Convert ZPLCConfig to runtime ProjectConfig
 */
function zplcConfigToProjectConfig(config: ZPLCConfig): ProjectConfig {
  // Get the first task's first program as the start POU
  const firstTask = config.tasks?.[0];
  const firstProgram = firstTask?.programs?.[0] || 'Main';

  return {
    name: config.name,
    taskMode: firstTask?.trigger === 'cyclic' ? 'cyclic' : 'freewheeling',
    cycleTimeMs: firstTask?.interval_ms ?? 10,
    priority: firstTask?.priority ?? 1,
    startPOU: firstProgram,
  };
}

// =============================================================================
// Default Project
// =============================================================================

const DEFAULT_PROJECT_ID = 'blinky';

/**
 * Load the default project (blinky)
 */
export function loadDefaultProject(): Promise<LoadedProjectWithMigration | null> {
  return loadProject(DEFAULT_PROJECT_ID);
}

/**
 * Get the default project ID
 */
export function getDefaultProjectId(): string {
  return DEFAULT_PROJECT_ID;
}

// =============================================================================
// File Content Helpers
// =============================================================================

/**
 * Get file content by project and filename (looks in src/)
 */
export async function getFileContent(projectId: string, filename: string): Promise<string | null> {
  if (!(`${`/projects/${projectId}/`}zplc.json` in projectConfigModules)) return null;
  try {
    const projectSourceModules = sourceModulesOf(await loadProjectFilesOnce());
    // Try src/ path first
    const srcPath = `/projects/${projectId}/src/${filename}`;
    if (projectSourceModules[srcPath]) {
      return projectSourceModules[srcPath];
    }

    // Fallback: try without src/ (for backwards compatibility)
    const directPath = `/projects/${projectId}/${filename}`;
    return projectSourceModules[directPath] || null;
  } catch {
    return null;
  }
}

/**
 * Check if a project exists
 */
export function projectExists(projectId: string): boolean {
  const configPath = `/projects/${projectId}/zplc.json`;
  return configPath in projectConfigModules;
}

// =============================================================================
// Language Helpers (re-export for convenience)
// =============================================================================

export { getLanguageFromFilename };

/**
 * Get file extension for visual languages (LD, FBD, SFC use .json internally)
 */
export function getFileExtension(language: PLCLanguage): string {
  switch (language) {
    case 'ST':
      return '.st';
    case 'IL':
      return '.il';
    case 'LD':
      return '.ld.json';
    case 'FBD':
      return '.fbd.json';
    case 'SFC':
      return '.sfc.json';
    default:
      return '.st';
  }
}
