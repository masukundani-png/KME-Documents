/** Record ids. Demo mode counts up in the browser; live mode needs ids that cannot collide between people. */
let live = false;
export const isLive = () => live;
export const setLiveIds = (v: boolean) => {
  live = v;
};
export const makeId = (prefix: string, seq: number): string => (live ? crypto.randomUUID() : `${prefix}-${seq}`);
