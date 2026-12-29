// auth/signedInBefore.ts
//
// Whether someone has ever been signed in on this browser. Login says «С
// возвращением!» only then; before, a first-time visitor was welcomed back too.

const KEY = "malako.signedInBefore";

export const rememberSignIn = (): void => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* private mode: they get the plain title next time */
  }
};

export const hasSignedInBefore = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
