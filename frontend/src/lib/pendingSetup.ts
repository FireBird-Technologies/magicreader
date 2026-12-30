/** A book's setup request, started on the last setup step and awaited by the Preparing screen,
 *  so the screen can open the moment the reader presses the button instead of after the request. */
const pending = new Map<string, Promise<unknown>>();

export function startSetup(id: string, request: Promise<unknown>) {
  request.catch(() => {}); // the Preparing screen shows the error
  pending.set(id, request);
}

export const pendingSetup = (id: string) => pending.get(id);
export const clearSetup = (id: string) => pending.delete(id);
