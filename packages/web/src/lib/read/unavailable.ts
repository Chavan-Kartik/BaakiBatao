/**
 * The reader itself did not arrive: a dropped connection, not a bad document.
 * Kept apart so nobody is told that a good file is damaged.
 */
export class ReaderUnavailable extends Error {
  constructor() {
    super('The document reader could not be downloaded. Check your connection, then try again. Your files are still here.');
    this.name = 'ReaderUnavailable';
  }
}

export const orUnavailable = <T>(loading: Promise<T>): Promise<T> =>
  loading.catch(() => {
    throw new ReaderUnavailable();
  });
