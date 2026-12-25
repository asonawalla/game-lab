/**
 * Work that is done once per page, in slices short enough to hide between two frames of a menu.
 * make: a generator function that yields between slices and returns the result.
 *   step()  does the next slice; true once the result is there       get()  the result, doing whatever is left on the spot
 */
export function sliced(make) {
  let job = null, value, done = false;
  const step = () => {
    if (done) return true;
    job ||= make(); const r = job.next();
    if (r.done) { value = r.value; done = true; job = null; }
    return done;
  };
  return { step, get() { while (!step()); return value; } };
}
