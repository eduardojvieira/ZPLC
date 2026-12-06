/** XR-02, the editor share: the routes to the states the owner named on 2026-12-06 (stub, routes to come). */
import { dirname, join } from 'node:path';

import type { Route } from './routes';

/** The routes of this share, after those of routes.ts. */
export const EDITOR_ROUTES: Route[] = [];
/** The project the simulation launch opens: a sibling of the shared fixture. */
export const statesProject = (project: string): string => join(dirname(project), 'blinky-states');
/** Writes the project of the simulation launch from the shared fixture and returns its folder. */
export const writeStatesFixture = (project: string): string => statesProject(project);
