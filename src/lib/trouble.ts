// What went wrong on a visitor's device, whether or not the page got over it: lib/visits.ts writes it into the visit
// log next to the page's errors, where it can be looked up. Kept until the log is there to take it.
type Trouble = { target: string; label: string };
let early: Trouble[] = [];
let write: ((trouble: Trouble) => void) | undefined;

export function report(target: string, label: string) {
  if (write) write({ target, label });
  else if (early.length < 10) early.push({ target, label });
}

/** An error the page goes on after: for the console, and through it for the log. */
export const fault = (error: unknown) => ("reportError" in globalThis ? globalThis.reportError(error) : console.error(error));

export function takeReports(writer: (trouble: Trouble) => void) {
  write = writer;
  early.forEach(writer);
  early = [];
}
