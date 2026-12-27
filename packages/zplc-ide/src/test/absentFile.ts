/** `getFile` of a fake file handle whose file is not on the disk yet: every save looks at what is there before it writes (RB-14). */
export const absentFile = async (): Promise<never> => {
  throw Object.assign(new Error('not found'), { name: 'NotFoundError' });
};
