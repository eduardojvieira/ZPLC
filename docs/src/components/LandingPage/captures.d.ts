// Types of captures.js, for the tests under tools/docs that import it.
export const CAPTURED: Record<string, string>;
export function landingCaptures(
  lang: string,
  captured?: Record<string, string>,
): {
  editor: (id: string) => { light: string; dark: string } | undefined;
  lessonChecked: { light: string; dark: string } | undefined;
  plantAtSpeed: string | undefined;
  plantInMotion: string | undefined;
};
